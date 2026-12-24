import { NextResponse } from "next/server";

import { createAdminSupabaseClient } from "@/lib/auth";
import { storeIntegrationCredentials } from "@/lib/integrations/credentials";
import {
  createIntegrationConnection,
  getIntegrationConnectionByProvider,
} from "@/lib/integrations/database";
import { getActiveWorkspaceContext } from "@/lib/workspaces/server";

export const dynamic = "force-dynamic";

function reject(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}

export async function POST(request: Request) {
  const context = await getActiveWorkspaceContext();
  if (!context) return reject("Unauthorized.", 401);
  if (!["owner", "admin"].includes(context.membership.role)) {
    return reject("Only workspace owners and admins can connect Twilio.", 403);
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const accountSid = String(body?.accountSid ?? "").trim();
  const authToken = String(body?.authToken ?? "").trim();
  const phoneNumber = String(body?.phoneNumber ?? "").replace(/[\s().-]/g, "");

  if (!/^AC[0-9a-f]{32}$/i.test(accountSid)) return reject("Account SID must start with AC.", 400);
  if (!/^[0-9a-f]{32}$/i.test(authToken)) return reject("Auth Token must be 32 characters.", 400);
  if (!/^\+[1-9]\d{6,14}$/.test(phoneNumber)) return reject("Use the full number, like +15551234567.", 400);

  try {
    // Twilio itself confirms the token works and the account owns this number.
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(phoneNumber)}`,
      {
        headers: { Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (response.status === 401 || response.status === 404) {
      return reject("Twilio rejected the Account SID or Auth Token.", 422);
    }
    if (!response.ok) return reject("Twilio could not be reached. Try again.", 502);

    const owned = (await response.json()) as { incoming_phone_numbers?: Array<{ phone_number?: string }> };
    if (!owned.incoming_phone_numbers?.some((entry) => entry.phone_number === phoneNumber)) {
      return reject("This Twilio account does not own that number.", 422);
    }

    const supabase = createAdminSupabaseClient();
    const scope = { workspaceId: context.workspace.id, actorUserId: context.user.id };
    const connection =
      (await getIntegrationConnectionByProvider(supabase, scope.workspaceId, "twilio")) ??
      (await createIntegrationConnection(supabase, scope, {
        providerId: "twilio",
        environment: "production",
        name: "Twilio",
      }));

    await storeIntegrationCredentials(supabase, scope, {
      connectionId: connection.id,
      values: { account_sid: accountSid, auth_token: authToken, phone_number: phoneNumber },
    });

    const { error } = await supabase
      .from("integrations")
      .update({
        status: "connected",
        status_reason: "Number ownership verified with Twilio.",
        external_account_id: phoneNumber,
        external_account_label: phoneNumber,
        connected_at: new Date().toISOString(),
        last_error_code: null,
        last_error_message: null,
      })
      .eq("id", connection.id)
      .eq("workspace_id", scope.workspaceId);
    if (error) throw error;

    const origin = process.env.J10_APP_URL?.trim() || new URL(request.url).origin;
    return NextResponse.json({
      success: true,
      phoneNumber,
      webhookUrl: new URL("/api/webhooks/twilio/sms", origin).toString(),
      voiceWebhookUrl: new URL("/api/webhooks/twilio/voice", origin).toString(),
    });
  } catch (error) {
    console.error("[Twilio Connect] Failed:", (error as { code?: string })?.code ?? "unknown");
    return reject("Twilio could not be connected.", 500);
  }
}
