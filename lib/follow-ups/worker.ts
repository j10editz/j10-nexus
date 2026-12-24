import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getWorkspaceBotConfig } from "@/lib/ai/telegram-assistant";
import { validTimeZone } from "@/lib/ai/clock";
import { addDays, localTime, momentOf, type Lang } from "@/lib/booking/time";
import { languageOf } from "@/lib/booking/understand";
import { tellCustomer } from "@/lib/booking/worker";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { digestText, estimateCheckIn, reviewAsk } from "./messages";
import { followUpSettings } from "./settings";

const HOUR = 3_600_000;
/** The scheduler has a minute for everything. The rest goes out in the next one. */
const PER_RUN = 20;
/** The middle of the country, for a business that never saved its time zone. */
const zoneOf = (timezone: unknown) => validTimeZone(timezone) ?? "America/Chicago";

/** Customers hear from a business between 10 AM and 7 PM. */
export function isPoliteHour(now: Date, zone: string) {
  const { minutes } = localTime(now, zone);
  return minutes >= 600 && minutes < 1140;
}

function businesses(supabase: SupabaseClient) {
  const known = new Map<string, Promise<{ name: string; zone: string; settings: ReturnType<typeof followUpSettings> }>>();
  return (workspaceId: string) => {
    let found = known.get(workspaceId);
    if (!found) {
      found = getWorkspaceBotConfig(supabase, workspaceId).then(({ config, brandName }) => ({
        name: config.business_name || brandName, zone: zoneOf(config.timezone), settings: followUpSettings(config.follow_ups),
      }));
      known.set(workspaceId, found);
    }
    return found;
  };
}

/** Who we write to, and in the language they last wrote in. */
async function customer(supabase: SupabaseClient, workspaceId: string, threadId: string) {
  const [{ data: thread }, { data: last }] = await Promise.all([
    supabase.from("inbox_threads").select("channel, contact_id, contact:contacts!inbox_threads_contact_id_fkey(name)").eq("id", threadId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("inbox_messages").select("content").eq("workspace_id", workspaceId).eq("thread_id", threadId).eq("direction", "inbound").order("created_at", { ascending: false }).limit(3),
  ]);
  const contact = thread?.contact as { name?: string } | { name?: string }[] | null | undefined;
  const lang: Lang = (last ?? []).some((message) => languageOf(message.content ?? "") === "es") ? "es" : "en";
  return { channel: String(thread?.channel ?? ""), contactId: (thread?.contact_id ?? null) as string | null, name: (Array.isArray(contact) ? contact[0] : contact)?.name ?? "", lang };
}

export async function runEstimates(supabase: SupabaseClient, now = new Date()) {
  const { data, error } = await supabase.rpc("estimates_to_act");
  if (error) throw new Error(`Estimates could not be read: ${error.message}`);
  const business = businesses(supabase);
  let sent = 0;
  for (const row of (data ?? []) as { thread_id: string; workspace_id: string; sent_at: string; follow_ups: number; action: "close" | "answered" | "write" }[]) {
    // Every change names the state it was read in, so two workers at once act once.
    const claim = (values: Record<string, unknown>) =>
      supabase.from("estimate_follow_ups").update(values)
        .eq("thread_id", row.thread_id).eq("status", "open").eq("sent_at", row.sent_at).eq("follow_ups", row.follow_ups).select("thread_id").maybeSingle();

    if (row.action !== "write") {
      const { data: closed } = await claim({ status: row.action === "answered" ? "answered" : "closed" });
      if (closed && row.action === "answered") {
        await alertWorkspaceOwners(supabase, {
          workspaceId: row.workspace_id, type: "estimate", title: "A customer answered after your estimate",
          message: "Open your inbox to read it. J10 stopped checking in with them.", dedupeKey: `estimate:${row.thread_id}:${row.sent_at}:answered`,
        });
      }
      continue;
    }
    const { name, zone } = await business(row.workspace_id);
    if (!isPoliteHour(now, zone)) continue;
    const { data: claimed } = await claim({ follow_ups: row.follow_ups + 1, last_follow_up_at: now.toISOString() });
    if (!claimed) continue;

    const who = await customer(supabase, row.workspace_id, row.thread_id);
    const result = await tellCustomer(
      supabase, { workspace_id: row.workspace_id, thread_id: row.thread_id, contact_id: who.contactId },
      estimateCheckIn({ business: name, name: who.name, lang: who.lang, round: row.follow_ups, channel: who.channel }),
      `estimate:${row.thread_id}:${row.sent_at}:${row.follow_ups}`, { followUp: "estimate" },
    );
    if (result !== "sent") {
      await alertWorkspaceOwners(supabase, {
        workspaceId: row.workspace_id, type: "estimate", title: "Time to follow up on an estimate",
        message: "A customer has not answered your estimate, and J10 could not write to them itself. Call them or send a message.",
        href: "/dashboard/inbox", dedupeKey: `estimate:${row.thread_id}:${row.sent_at}:${row.follow_ups}`,
      });
    }
    if (++sent >= PER_RUN) break;
  }
  return sent;
}

/** Asks every customer the same way, once, an hour or more after their first finished booking. */
export async function askForReviews(supabase: SupabaseClient, now = new Date()) {
  const { data: on, error: notRead } = await supabase.from("bot_configurations").select("workspace_id").eq("follow_ups->>reviews", "true").limit(1000);
  if (notRead) throw new Error(`Review settings could not be read: ${notRead.message}`);
  if (!on?.length) return 0;
  const { data, error } = await supabase
    .from("crm_bookings").select("id, workspace_id, thread_id, contact_id, contacts!inner(review_asked_at)")
    .in("workspace_id", on.map((row) => row.workspace_id)).eq("status", "completed").not("thread_id", "is", null).is("contacts.review_asked_at", null)
    .gte("completed_at", new Date(+now - 72 * HOUR).toISOString()).lte("completed_at", new Date(+now - HOUR).toISOString())
    .order("completed_at").limit(500);
  if (error) throw new Error(`Finished bookings could not be read: ${error.message}`);

  const business = businesses(supabase);
  let sent = 0;
  for (const booking of data ?? []) {
    const { zone, settings } = await business(booking.workspace_id);
    if (!settings.reviews || !isPoliteHour(now, zone)) continue;
    const { data: claimed } = await supabase
      .from("contacts").update({ review_asked_at: now.toISOString() })
      .eq("id", booking.contact_id).eq("workspace_id", booking.workspace_id).is("review_asked_at", null).select("id").maybeSingle();
    if (!claimed) continue;
    const who = await customer(supabase, booking.workspace_id, booking.thread_id);
    const result = await tellCustomer(supabase, booking, reviewAsk({ link: settings.reviewLink, name: who.name, lang: who.lang, channel: who.channel }), `review:${booking.contact_id}`, { followUp: "review" });
    if (result !== "sent") {
      await alertWorkspaceOwners(supabase, {
        workspaceId: booking.workspace_id, type: "review", title: "Ask for a review yourself",
        message: "J10 could not write to a customer whose booking is done. Copy the message from Reviews and send it to them.",
        href: "/dashboard/reviews", needsAttention: false, dedupeKey: "review_not_sent",
      });
    }
    if (++sent >= PER_RUN) break;
  }
  return sent;
}

/** One summary each morning, between 8 and noon at the business. Quiet days send nothing. */
export async function sendDigests(supabase: SupabaseClient, now = new Date()) {
  const { data, error } = await supabase
    .from("bot_configurations").select("workspace_id, timezone, digest_on")
    .or("follow_ups->>digest.is.null,follow_ups->>digest.neq.false")
    .order("digest_on", { ascending: true, nullsFirst: true }).limit(1000);
  if (error) throw new Error(`Digest settings could not be read: ${error.message}`);
  let sent = 0;
  let checked = 0;
  for (const row of data ?? []) {
    const zone = zoneOf(row.timezone);
    const { day, minutes } = localTime(now, zone);
    if (minutes < 480 || minutes >= 720 || (row.digest_on && row.digest_on >= day)) continue;
    if (++checked > 60 || sent >= PER_RUN) break;
    const { data: claimed } = await supabase
      .from("bot_configurations").update({ digest_on: day }).eq("workspace_id", row.workspace_id)
      .or(`digest_on.is.null,digest_on.lt.${day}`).select("workspace_id").maybeSingle();
    if (!claimed) continue;
    const midnight = (date: string) => (momentOf(date, 0, zone) ?? momentOf(date, 60, zone) ?? new Date(`${date}T00:00:00Z`)).toISOString();
    const { data: numbers, error: notCounted } = await supabase.rpc("owner_digest", {
      p_workspace_id: row.workspace_id, p_yesterday: midnight(addDays(day, -1)), p_today: midnight(day), p_tomorrow: midnight(addDays(day, 1)),
    });
    if (notCounted) {
      console.error("A morning summary could not be counted:", notCounted.message);
      continue;
    }
    const text = digestText(numbers, zone);
    if (!text) continue;
    await alertWorkspaceOwners(supabase, { workspaceId: row.workspace_id, type: "digest", ...text, href: "/dashboard", needsAttention: false, dedupeKey: `digest:${day}` });
    sent += 1;
  }
  return sent;
}

export async function runFollowUpWorker(supabase: SupabaseClient) {
  const jobs = { estimates: runEstimates, reviews: askForReviews, digests: sendDigests };
  const results = await Promise.allSettled(Object.values(jobs).map((job) => job(supabase)));
  return Object.fromEntries(Object.keys(jobs).map((name, index) => {
    const result = results[index];
    if (result.status === "rejected") console.error("Follow-up worker:", result.reason instanceof Error ? result.reason.message : "unknown error");
    return [name, result.status === "fulfilled" ? result.value : null];
  }));
}
