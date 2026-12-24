import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BillingRequiredError,
  releaseWorkspaceQuota,
  reserveWorkspaceQuota,
} from "@/lib/billing/entitlements";
import {
  credentialReader,
  resolveChannelBillableMetric,
  resolveWorkspaceChannelCredentials,
  sendChannelProviderMessage,
} from "@/lib/omnichannel/dispatch";
import type { MarketingCampaign } from "@/types/marketing";

/** One request must finish before the server's time limit. */
export const BROADCAST_LIMIT = 200;
const PARALLEL_SENDS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const OPT_OUT = /^\s*(stop|unsubscribe|cancel|baja|parar|arr[eê]t)\s*[.!]?\s*$/i;
const SEGMENT_TYPES = { leads: "Lead", prospects: "Prospect", customers: "Customer" } as const;

export class BroadcastError extends Error {}

type Contact = { id: string; name: string | null; phone: string | null; email: string | null };

export interface BroadcastResult {
  targeted: number;
  sent: number;
  failed: number;
  noConsent: number;
  noAddress: number;
  outsideWindow: number;
  notAttempted: number;
  firstError?: string;
}

async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
}

/** Contacts whose most recent marketing choice for this channel is a yes, and phones that said no. */
async function contactsWithConsent(supabase: SupabaseClient, workspaceId: string, channel: string) {
  const rows = await fetchAll<{
    status: string;
    intake: { contact_id: string | null; normalized_phone?: string | null } | null;
  }>((from, to) =>
    supabase
      .from("lead_intake_consents")
      .select("status, intake:lead_intakes(contact_id, normalized_phone)")
      .eq("workspace_id", workspaceId)
      .eq("purpose", "marketing")
      .eq("communication_channel", channel)
      .order("captured_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  const latest = new Map<string, string>();
  // A STOP counts for the phone number even when it could not be tied to one contact.
  const latestByPhone = new Map<string, string>();
  for (const row of rows) {
    if (row.intake?.contact_id) latest.set(row.intake.contact_id, row.status);
    if (row.intake?.normalized_phone) latestByPhone.set(row.intake.normalized_phone, row.status);
  }
  return (contact: Contact) =>
    latest.get(contact.id) === "granted" &&
    latestByPhone.get((contact.phone ?? "").replace(/\D/g, "")) !== "revoked";
}

/** WhatsApp only delivers free text within 24 hours of the customer's last message. */
async function contactsInWhatsAppWindow(supabase: SupabaseClient, workspaceId: string) {
  const rows = await fetchAll<{ content: string; thread: { contact_id: string | null } | null }>((from, to) =>
    supabase
      .from("inbox_messages")
      .select("content, thread:inbox_threads!inner(contact_id, channel)")
      .eq("workspace_id", workspaceId)
      .eq("direction", "inbound")
      .eq("thread.channel", "whatsapp")
      .gte("created_at", new Date(Date.now() - DAY_MS).toISOString())
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  const open = new Map<string, boolean>();
  for (const row of rows) {
    if (row.thread?.contact_id) open.set(row.thread.contact_id, !OPT_OUT.test(row.content));
  }
  return new Set([...open].filter(([, allowed]) => allowed).map(([id]) => id));
}

/**
 * Sends a campaign for real from the business's own account and records only what happened.
 * The campaign must already be claimed (status "sending") so it cannot go out twice.
 */
async function sendCampaign(
  supabase: SupabaseClient,
  campaign: MarketingCampaign & { workspace_id: string },
): Promise<BroadcastResult> {
  const { workspace_id: workspaceId, channel } = campaign;

  if (channel === "social") throw new BroadcastError("Social posts cannot be sent as direct messages.");
  // Before enabling this, every email needs an unsubscribe link and the business's postal address.
  if (channel === "email") {
    throw new BroadcastError("Email broadcasts are not available yet: a business cannot connect its own sending domain.");
  }

  const { credentials, isSharedPlatform } = await resolveWorkspaceChannelCredentials(supabase, workspaceId, channel);
  if (isSharedPlatform) {
    throw new BroadcastError(
      `Connect your own ${channel === "sms" ? "Twilio" : "WhatsApp Business"} account in Integrations before sending a broadcast.`,
    );
  }

  const segmentType = campaign.audience_segment === "all" ? null : SEGMENT_TYPES[campaign.audience_segment];
  const contacts = await fetchAll<Contact>((from, to) => {
    let query = supabase
      .from("contacts")
      .select("id, name, phone, email")
      .eq("workspace_id", workspaceId)
      .order("id", { ascending: true })
      .range(from, to);
    if (segmentType) query = query.eq("type", segmentType);
    return query;
  });

  const consented = await contactsWithConsent(supabase, workspaceId, channel);
  const inWindow = channel === "whatsapp" ? await contactsInWhatsAppWindow(supabase, workspaceId) : null;

  const result: BroadcastResult = {
    targeted: contacts.length,
    sent: 0,
    failed: 0,
    noConsent: 0,
    noAddress: 0,
    outsideWindow: 0,
    notAttempted: 0,
  };
  const queue: Contact[] = [];
  const seen = new Set<string>();
  for (const contact of contacts) {
    const phone = contact.phone?.replace(/[^\d+]/g, "");
    if (!consented(contact)) result.noConsent++;
    else if (!phone || seen.has(phone)) result.noAddress++;
    else if (inWindow && !inWindow.has(contact.id)) result.outsideWindow++;
    else {
      seen.add(phone);
      queue.push({ ...contact, phone });
    }
  }
  result.notAttempted = Math.max(0, queue.length - BROADCAST_LIMIT);
  const recipients = queue.slice(0, BROADCAST_LIMIT);
  let outOfQuota = false;

  const sendOne = async (contact: Contact) => {
    if (outOfQuota) {
      result.notAttempted++;
      return;
    }
    let reservationId: string;
    try {
      const reservation = await reserveWorkspaceQuota(supabase, {
        workspaceId,
        metricName: resolveChannelBillableMetric(channel),
        quantity: 1,
        reservationId: `campaign-${campaign.id}-${contact.id}-${Date.now()}`,
        actorUserId: campaign.user_id,
        metadata: { campaignId: campaign.id, channel },
      });
      reservationId = reservation.reservationId;
    } catch (error) {
      if (!(error instanceof BillingRequiredError)) throw error;
      outOfQuota = true;
      result.notAttempted++;
      result.firstError ??= error.message;
      return;
    }

    const firstName = contact.name?.trim().split(/\s+/)[0] || "there";
    const outcome = await sendChannelProviderMessage({
      channel,
      recipient: contact.phone!,
      body: campaign.message_template.replace(/\{\{\s*name\s*\}\}/gi, () => firstName),
      credentials,
    });
    if (outcome.status === "failed" || outcome.status === "unavailable") {
      result.failed++;
      result.firstError ??= outcome.error;
      // Clients cannot refund their own usage, so the server does it.
      await releaseWorkspaceQuota(credentialReader(supabase), {
        workspaceId,
        quantity: 1,
        reservationId,
        reason: "campaign_send_failed",
      }).catch(() => null);
    } else {
      result.sent++;
    }
  };

  for (let i = 0; i < recipients.length; i += PARALLEL_SENDS) {
    const outcomes = await Promise.allSettled(recipients.slice(i, i + PARALLEL_SENDS).map(sendOne));
    for (const outcome of outcomes) {
      if (outcome.status === "rejected") {
        result.failed++;
        result.firstError ??= outcome.reason instanceof Error ? outcome.reason.message : "Sending failed.";
      }
    }
  }
  return result;
}

export function describeBroadcast(result: BroadcastResult): string {
  const parts = [`${result.sent} sent`];
  if (result.failed) parts.push(`${result.failed} failed`);
  if (result.noConsent) parts.push(`${result.noConsent} skipped without marketing consent`);
  if (result.noAddress) parts.push(`${result.noAddress} skipped with no phone or a duplicate`);
  if (result.outsideWindow) {
    parts.push(`${result.outsideWindow} skipped because they have not written on WhatsApp in the last 24 hours`);
  }
  if (result.notAttempted) parts.push(`${result.notAttempted} not attempted (message limit)`);
  return `${parts.join(", ")}.${result.firstError ? ` First error: ${result.firstError}` : ""}`;
}

/** Claims a saved campaign, sends it, and stores the real counts. */
export async function runCampaign(
  supabase: SupabaseClient,
  { workspaceId, campaignId }: { workspaceId: string; campaignId: string },
): Promise<{ campaign: MarketingCampaign; result: BroadcastResult }> {
  const { data: claimed, error: claimError } = await supabase
    .from("marketing_campaigns")
    .update({ status: "sending", updated_at: new Date().toISOString() })
    .eq("id", campaignId)
    .eq("workspace_id", workspaceId)
    .in("status", ["draft", "scheduled", "paused"])
    .select("*")
    .maybeSingle();
  if (claimError) throw new Error(claimError.message);
  if (!claimed) throw new BroadcastError("This campaign was already sent or is being sent now.");

  const save = async (values: Record<string, unknown>) => {
    const { data, error } = await supabase
      .from("marketing_campaigns")
      .update({ ...values, updated_at: new Date().toISOString() })
      .eq("id", campaignId)
      .eq("workspace_id", workspaceId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as MarketingCampaign;
  };

  let result: BroadcastResult;
  try {
    result = await sendCampaign(supabase, claimed);
  } catch (error) {
    // Nothing went out, so the owner can fix the problem and try again.
    await save({ status: "paused" });
    throw error;
  }

  // Delivered, read and replied stay at zero: providers have not confirmed them.
  const campaign = await save({
    status: result.sent > 0 ? "completed" : "paused",
    target_count: result.targeted,
    sent_count: result.sent,
    completed_at: result.sent > 0 ? new Date().toISOString() : null,
  });

  await supabase.from("activity_logs").insert({
    workspace_id: workspaceId,
    user_id: campaign.user_id,
    action: "marketing_broadcast_sent",
    entity_type: "marketing_campaign",
    entity_id: campaignId,
    title: `Broadcast: ${campaign.name}`,
    description: describeBroadcast(result),
    metadata: { channel: campaign.channel, ...result },
  });

  return { campaign, result };
}

/** Sends every scheduled campaign whose time has come. */
export async function runDueCampaigns(supabase: SupabaseClient, limit = 3) {
  const { data, error } = await supabase
    .from("marketing_campaigns")
    .select("id, workspace_id")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);

  let sent = 0;
  let failed = 0;
  for (const row of data ?? []) {
    try {
      const { result } = await runCampaign(supabase, { workspaceId: row.workspace_id, campaignId: row.id });
      if (result.sent > 0) sent++;
      else failed++;
    } catch (err) {
      failed++;
      console.error("Scheduled campaign failed:", row.id, err instanceof Error ? err.message : "unknown error");
    }
  }
  return { sent, failed };
}
