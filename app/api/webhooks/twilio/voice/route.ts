import { NextResponse, after } from "next/server";
import { reportProblem } from "@/lib/health/problem-alert";
import { resolveTwilioOwner } from "@/lib/integrations/providers/twilio/webhook";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { textBackMissedCall } from "@/lib/sms/receptionist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const escapeXml = (text: string) =>
  text.replace(/[<>&'"]/g, (char) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[char]!);

const say = (text: string) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>${escapeXml(text)}</Say><Hangup/></Response>`, {
    headers: { "Content-Type": "text/xml; charset=utf-8", "Cache-Control": "no-store" },
  });

/** The business forwards unanswered calls to its Twilio number, so every call that lands here was missed. */
export async function POST(request: Request) {
  try {
    const params = Object.fromEntries(new URLSearchParams(await request.text()));
    const callSid = params.CallSid?.trim();
    if (!callSid || !params.To) return NextResponse.json({ error: "Missing Twilio call fields." }, { status: 400 });

    const supabase = createWebhookServiceClient();
    const resolved = await resolveTwilioOwner(supabase, request, params);
    if ("error" in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

    const { businessName, texted } = await textBackMissedCall(supabase, {
      workspaceId: resolved.owner.workspace_id,
      integrationId: resolved.owner.id,
      callSid,
      fromPhone: params.From?.trim() ?? "",
      ownPhones: [params.To, params.ForwardedFrom].filter(Boolean).map((phone) => phone.trim()),
      origin: process.env.J10_APP_URL?.trim() || new URL(request.url).origin,
      defer: (task) =>
        after(() => task().catch((error) => console.error("[Twilio Voice] Automation failed:", error instanceof Error ? error.message : "unknown error"))),
    });
    return say(
      texted
        ? `Sorry, ${businessName} missed your call. We sent you a text message. Please reply to it and we will help you.`
        : `Sorry, ${businessName} can't take your call right now. Please try again later.`,
    );
  } catch (error) {
    console.error("[Twilio Voice Webhook] Error:", error instanceof Error ? error.message : "unknown error");
    after(() => reportProblem("Missed-call webhook", error));
    return say("Sorry, we can't take your call right now. Please try again later.");
  }
}
