import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { billingAlert, getWorkspaceBotConfig, unansweredAlert } from "@/lib/ai/telegram-assistant";
import { generateAndSendWhatsAppAIResponse } from "@/lib/ai/whatsapp-assistant";
import { assertWorkspaceEntitlement, BillingRequiredError } from "@/lib/billing/entitlements";
import { recordCanonicalLeadIntake } from "@/lib/leads/intake";
import { optOutRequest } from "@/lib/messaging/opt-out";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { dispatchOmnichannelMessage } from "@/lib/omnichannel/dispatch";

/** Two auto-responders must not text each other forever. */
const MAX_REPLIES_PER_HOUR = 20;
/** Short codes, hidden numbers and "anonymous" cannot receive a normal text. */
const isTextable = (phone: string) => /^\+[1-9]\d{9,14}$/.test(phone);

/** Answers one incoming text. Never throws: the message is already saved in the inbox. */
export async function replyToSms(
  supabase: SupabaseClient,
  sms: { workspaceId: string; integrationId: string; threadId?: string | null; fromPhone: string; toPhone: string; body: string; messageSid: string },
) {
  // Twilio confirms STOP and START to the customer itself.
  if (optOutRequest(sms.body, "sms") || !isTextable(sms.fromPhone) || sms.fromPhone === sms.toPhone) return;
  try {
    if (!sms.threadId) throw new Error("no conversation was saved for this text");
    const { count, error } = await supabase
      .from("inbox_messages")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", sms.workspaceId)
      .eq("thread_id", sms.threadId)
      .eq("direction", "outbound")
      .neq("delivery_status", "failed")
      .gte("created_at", new Date(Date.now() - 3_600_000).toISOString());
    if (error) throw error;
    if ((count ?? 0) >= MAX_REPLIES_PER_HOUR) throw new Error("hourly reply limit reached");

    const result = await generateAndSendWhatsAppAIResponse({
      supabase,
      channel: "sms",
      workspaceId: sms.workspaceId,
      integrationId: sms.integrationId,
      threadId: sms.threadId,
      recipientPhone: sms.fromPhone,
      inboundText: sms.body,
      senderName: "SMS Client",
      inboundWamid: sms.messageSid,
    });
    if (result.deliveryStatus === "failed" && !result.skippedReason) throw new Error(result.error || "send failed");
  } catch (error) {
    console.error("[SMS] No reply was sent:", error instanceof Error ? error.message : "unknown error");
    await alertWorkspaceOwners(supabase, unansweredAlert(sms.workspaceId, sms.threadId ?? "sms"));
  }
}

export const missedCallText = (businessName: string) =>
  `Hi, this is ${businessName}. Sorry we missed your call. How can we help? Reply here to reach our automated assistant or our team. Reply STOP to opt out.`;

/**
 * Saves a missed call and texts the caller, at most once a day.
 * Returns whether a text really went out, so the caller is told the truth.
 */
export async function textBackMissedCall(
  supabase: SupabaseClient,
  call: {
    workspaceId: string;
    integrationId: string;
    callSid: string;
    fromPhone: string;
    /** The business's own numbers: some phone companies hide the caller behind them. */
    ownPhones: string[];
    origin: string;
    defer: (task: () => Promise<unknown>) => void;
  },
): Promise<{ businessName: string; texted: boolean }> {
  const { workspaceId, callSid, fromPhone } = call;
  const { config, brandName } = await getWorkspaceBotConfig(supabase, workspaceId);
  const businessName = config.business_name || brandName;
  if (!isTextable(fromPhone) || call.ownPhones.includes(fromPhone)) return { businessName, texted: false };

  const intake = await recordCanonicalLeadIntake(
    supabase,
    {
      workspaceId,
      source: "twilio",
      channel: "sms",
      name: fromPhone,
      email: null,
      phone: fromPhone,
      message: "Missed call",
      sourceEventId: callSid,
      idempotencyKey: `twilio_call_${callSid}`,
      metadata: { twilio_call_sid: callSid, integration_id: call.integrationId },
    },
    call.origin,
    call.defer,
  );
  if (!config.ai_enabled || config.missed_call_text === false) return { businessName, texted: false };

  try {
    await assertWorkspaceEntitlement(supabase, workspaceId, { requiredMessages: 1 });
  } catch (error) {
    if (!(error instanceof BillingRequiredError)) throw error;
    call.defer(() => alertWorkspaceOwners(supabase, billingAlert(workspaceId, error.message)));
    return { businessName, texted: false };
  }

  const { data: saved, error } = await supabase
    .from("lead_intakes")
    .select("thread_id")
    .eq("id", intake.intake_id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw error;

  const sent = saved?.thread_id
    ? await dispatchOmnichannelMessage(supabase, {
        workspaceId,
        threadId: saved.thread_id,
        channel: "sms",
        recipient: fromPhone,
        body: missedCallText(businessName),
        senderName: "Missed-call text-back",
        metadata: { idempotencyKey: `missed_call_${fromPhone}_${new Date().toISOString().slice(0, 10)}` },
      })
    : null;
  if (!sent?.success) {
    // After the response: Twilio waits only 15 seconds for an answer.
    call.defer(() =>
      alertWorkspaceOwners(supabase, {
        workspaceId,
        type: "ai",
        title: "You missed a call",
        message: "J10 could not text this caller back. Open your inbox and call them.",
        dedupeKey: `missed_call:${callSid}`,
      }),
    );
  }
  return { businessName, texted: sent?.success === true };
}
