import { NextResponse, after } from "next/server";
import { reportProblem } from "@/lib/health/problem-alert";
import { resolveTwilioOwner } from "@/lib/integrations/providers/twilio/webhook";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { dispatchTwilioInboundMessage } from "@/lib/omnichannel/dispatcher";
import { replyToSms } from "@/lib/sms/receptionist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reject(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}

export async function POST(request: Request) {
  try {
    const params = Object.fromEntries(new URLSearchParams(await request.text()));
    const messageSid = params.MessageSid?.trim();
    const fromPhone = params.From?.trim();
    const toPhone = params.To?.trim();
    const body = params.Body?.trim();

    if (!messageSid || !fromPhone || !toPhone || !body) {
      return reject("Missing required Twilio message fields (MessageSid, From, To, Body).", 400);
    }

    const supabase = createWebhookServiceClient();
    const resolved = await resolveTwilioOwner(supabase, request, params);
    if ("error" in resolved) return reject(resolved.error, resolved.status);

    const automations: Array<() => Promise<unknown>> = [];
    const result = await dispatchTwilioInboundMessage(supabase, {
      workspaceId: resolved.owner.workspace_id,
      integrationId: resolved.owner.id,
      fromPhone,
      toPhone,
      body,
      messageSid,
      senderName: params.FromCity ? `Client (${params.FromCity})` : "SMS Client",
      origin: process.env.J10_APP_URL?.trim() || new URL(request.url).origin,
      defer: (task) => automations.push(task),
    });

    after(() =>
      Promise.all([
        replyToSms(supabase, {
          workspaceId: resolved.owner.workspace_id,
          integrationId: resolved.owner.id,
          threadId: result.threadId,
          fromPhone,
          toPhone,
          body,
          messageSid,
        }),
        ...automations.map((task) =>
          task().catch((error) => console.error("[Twilio SMS] Automation failed:", error instanceof Error ? error.message : "unknown error")),
        ),
      ]),
    );

    return NextResponse.json({ success: true, accepted: true, messageSid, threadId: result.threadId });
  } catch (err) {
    console.error("[Twilio Inbound SMS Webhook] Error:", err);
    await reportProblem("Text message webhook", err);
    return reject("Internal error processing Twilio SMS.", 500);
  }
}
