import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { getIntegrationCredentials } from "@/lib/integrations/credentials";
import { safeStringEqual } from "@/lib/integrations/webhooks/crypto";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { dispatchTwilioInboundMessage } from "@/lib/omnichannel/dispatcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reject(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}

/** Twilio signs the public URL followed by every form field, sorted by name. */
function twilioSignature(authToken: string, url: string, params: Record<string, string>) {
  const data = Object.keys(params).sort().reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(data).digest("base64");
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

    const signature = request.headers.get("x-twilio-signature");
    if (!signature) return reject("Invalid Twilio signature.", 403);
    if (!/^\+?\d{3,15}$/.test(toPhone)) return reject("Unknown recipient number.", 404);

    const supabase = createWebhookServiceClient();
    const { data: matches, error } = await supabase
      .from("integrations")
      .select("id, workspace_id")
      .eq("provider", "twilio")
      .eq("status", "connected")
      .or(`external_account_id.eq.${toPhone},public_configuration->>phone_number.eq.${toPhone}`);

    if (error) throw error;
    if (!matches?.length) return reject("Unknown recipient number.", 404);

    const { pathname, search, origin } = new URL(request.url);
    const url = new URL(pathname + search, process.env.J10_APP_URL?.trim() || origin).toString();

    // The number's real owner is the workspace whose auth token signed the request.
    const owners = [];
    for (const match of matches) {
      const credentials = await getIntegrationCredentials(supabase, match.workspace_id, match.id);
      const authToken = credentials?.values.auth_token;
      if (authToken && safeStringEqual(signature, twilioSignature(authToken, url, params))) {
        owners.push(match);
      }
    }

    if (!owners.length) return reject("Invalid Twilio signature.", 403);
    if (owners.length > 1) return reject("Recipient number is linked to more than one connection.", 409);

    const result = await dispatchTwilioInboundMessage(supabase, {
      workspaceId: owners[0].workspace_id,
      integrationId: owners[0].id,
      fromPhone,
      toPhone,
      body,
      messageSid,
      senderName: params.FromCity ? `Client (${params.FromCity})` : "SMS Client",
    });

    return NextResponse.json({ success: true, accepted: true, messageSid, threadId: result.threadId });
  } catch (err) {
    console.error("[Twilio Inbound SMS Webhook] Error:", err);
    return reject("Internal error processing Twilio SMS.", 500);
  }
}
