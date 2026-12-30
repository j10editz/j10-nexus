import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { validTimeZone } from "@/lib/ai/clock";
import { getWorkspaceBotConfig } from "@/lib/ai/telegram-assistant";
import { assertWorkspaceEntitlement } from "@/lib/billing/entitlements";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { dispatchOmnichannelMessage } from "@/lib/omnichannel/dispatch";
import type { InboxChannel } from "@/types/inbox";
import { bookingFor } from "./desk";
import { addCalendarEvent, calendarConnection, removeCalendarEvent } from "./google-calendar";
import { localTime, sayWhen, type Lang } from "./time";

const HOUR = 3_600_000;
const COLUMNS = "id, workspace_id, contact_id, thread_id, title, notes, scheduled_at, duration_minutes, status, metadata, created_at, day_reminder_at, hour_reminder_at, calendar_sync";

export interface BookingRow {
  id: string;
  workspace_id: string;
  contact_id: string | null;
  thread_id: string | null;
  title: string;
  notes: string | null;
  scheduled_at: string;
  duration_minutes: number;
  status: string;
  metadata: { service?: string; lang?: Lang; confirmed?: boolean } | null;
  created_at: string;
  day_reminder_at: string | null;
  hour_reminder_at: string | null;
  calendar_sync: string;
}

/** Writes to the customer in the chat where they booked. Says honestly whether it went out. */
export async function tellCustomer(
  supabase: SupabaseClient,
  booking: Pick<BookingRow, "workspace_id" | "thread_id" | "contact_id">,
  body: string,
  idempotencyKey: string,
  /** Booking messages are marked so the AI never reads them. */
  kind: Record<string, unknown> = { booking: true },
): Promise<"sent" | "no_chat" | "failed"> {
  if (!booking.thread_id) return "no_chat";
  const { data: thread } = await supabase
    .from("inbox_threads").select("channel, external_thread_id, contact_id, metadata").eq("id", booking.thread_id).eq("workspace_id", booking.workspace_id).maybeSingle();
  if (!thread) return "no_chat";
  if (thread.metadata?.optedOut === true) return "failed";
  // Meta only takes a free message within 24 hours of the customer's last one.
  if (["whatsapp", "messenger", "instagram"].includes(thread.channel)) {
    const { data: last } = await supabase
      .from("inbox_messages").select("created_at").eq("workspace_id", booking.workspace_id).eq("thread_id", booking.thread_id).eq("direction", "inbound")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!last || Date.now() - Date.parse(last.created_at) > 23.5 * HOUR) return "failed";
  }
  let recipient = thread.metadata?.telegram_chat_id || thread.external_thread_id || "";
  if (["sms", "whatsapp"].includes(thread.channel) && thread.contact_id) {
    const { data: contact } = await supabase.from("contacts").select("phone").eq("id", thread.contact_id).eq("workspace_id", booking.workspace_id).maybeSingle();
    recipient = contact?.phone || recipient;
  }
  try {
    await assertWorkspaceEntitlement(supabase, booking.workspace_id, { requiredMessages: 1 });
    const sent = await dispatchOmnichannelMessage(supabase, {
      workspaceId: booking.workspace_id, threadId: booking.thread_id, channel: thread.channel as InboxChannel, recipient: String(recipient), body,
      senderName: "J10", metadata: {
        idempotencyKey, ...kind, keepUnread: true,
        ...(thread.metadata?.business_connection_id ? { business_connection_id: thread.metadata.business_connection_id } : {}),
      },
    });
    // The visitor may have closed the page, so the owner has to reach them another way.
    if (thread.channel === "webchat") return "no_chat";
    return sent.success ? "sent" : "failed";
  } catch (error) {
    console.error("Booking message was not sent:", error instanceof Error ? error.message : "unknown error");
    return "failed";
  }
}

const REMINDER = {
  en: (business: string, what: string) => `Reminder from ${business}: ${what}. Need to move or cancel it? Reply CHANGE.`,
  es: (business: string, what: string) => `Recordatorio de ${business}: ${what}. ¿Necesita moverla o cancelarla? Responda CAMBIAR.`,
};

/** Which reminder is due now, if any. Reminders go out between 8 AM and 9 PM at the business. */
export function dueReminder(booking: Pick<BookingRow, "scheduled_at" | "created_at" | "day_reminder_at" | "hour_reminder_at">, zone: string, now: Date): "day" | "hour" | null {
  const start = Date.parse(booking.scheduled_at);
  const left = start - +now;
  const { minutes } = localTime(now, zone);
  if (minutes < 480 || minutes >= 1260) return null;
  const age = start - Date.parse(booking.created_at);
  // Somebody who booked a moment ago does not need a reminder of it.
  if (!booking.hour_reminder_at && left <= 2 * HOUR && left > HOUR / 4 && age > 4 * HOUR) return "hour";
  if (!booking.day_reminder_at && left <= 24 * HOUR && left > 4 * HOUR && age > 26 * HOUR) return "day";
  return null;
}

export async function sendDueReminders(supabase: SupabaseClient, now = new Date()) {
  const { data, error } = await supabase
    .from("crm_bookings").select(COLUMNS)
    .eq("status", "scheduled").not("thread_id", "is", null)
    .or("day_reminder_at.is.null,hour_reminder_at.is.null")
    .gt("scheduled_at", new Date(+now + HOUR / 4).toISOString())
    .lte("scheduled_at", new Date(+now + 24 * HOUR).toISOString())
    .order("scheduled_at").limit(1000);
  if (error) throw new Error(`Bookings could not be read for reminders: ${error.message}`);

  const businesses = new Map<string, { zone: string; name: string } | null>();
  let sent = 0;
  for (const booking of (data ?? []) as BookingRow[]) {
    if (!businesses.has(booking.workspace_id)) {
      const { config, brandName } = await getWorkspaceBotConfig(supabase, booking.workspace_id);
      const on = bookingFor(config);
      businesses.set(booking.workspace_id, on?.settings.reminders ? { zone: on.zone, name: config.business_name || brandName } : null);
    }
    const business = businesses.get(booking.workspace_id);
    const kind = business && dueReminder(booking, business.zone, now);
    if (!business || !kind) continue;

    // Claimed before sending: two workers at once still send one reminder.
    const column = kind === "day" ? "day_reminder_at" : "hour_reminder_at";
    const { data: claimed } = await supabase
      .from("crm_bookings").update({ [column]: now.toISOString() })
      .eq("id", booking.id).eq("status", "scheduled").eq("scheduled_at", booking.scheduled_at).is(column, null).select("id").maybeSingle();
    if (!claimed) continue;

    const lang: Lang = booking.metadata?.lang === "es" ? "es" : "en";
    const what = `${booking.metadata?.service || (lang === "es" ? "su cita" : "your appointment")}, ${sayWhen(new Date(booking.scheduled_at), business.zone, lang)}`;
    const result = await tellCustomer(supabase, booking, REMINDER[lang](business.name, what), `reminder:${booking.id}:${kind}`);
    if (result === "sent") sent += 1;
    else {
      await alertWorkspaceOwners(supabase, {
        workspaceId: booking.workspace_id, type: "booking", title: "A reminder was not sent",
        message: `J10 could not remind the customer booked for ${sayWhen(new Date(booking.scheduled_at), business.zone, "en")}. Call or write to them yourself.`,
        href: "/dashboard/booking", dedupeKey: `reminder:${booking.id}`, dedupeHours: 48,
      });
    }
    // The scheduler has a minute for everything. The rest goes out in the next one.
    if (sent >= 25) break;
  }
  return sent;
}

/** Copies new and canceled bookings to the owner's Google Calendar. A failed one is tried again every minute. */
export async function syncCalendars(supabase: SupabaseClient, now = new Date()) {
  const { data: connections, error } = await supabase
    .from("integrations").select("workspace_id").eq("provider", "google-calendar").eq("status", "connected").order("updated_at").limit(500);
  if (error) throw new Error(`Calendar connections could not be read: ${error.message}`);
  if (!connections?.length) return 0;
  const { data, error: notRead } = await supabase
    .from("crm_bookings").select(COLUMNS)
    .in("workspace_id", connections.map((row) => row.workspace_id)).in("calendar_sync", ["add", "remove"])
    .gt("scheduled_at", now.toISOString()).order("updated_at").limit(40);
  if (notRead) throw new Error(`Bookings could not be read for the calendar: ${notRead.message}`);

  let synced = 0;
  const failed = new Set<string>();
  for (const booking of (data ?? []) as BookingRow[]) {
    // One broken calendar must not hold up everybody else's.
    if (failed.has(booking.workspace_id)) continue;
    try {
      const connection = await calendarConnection(supabase, booking.workspace_id);
      if (!connection?.working) continue;
      if (booking.calendar_sync === "add") {
        const { config } = await getWorkspaceBotConfig(supabase, booking.workspace_id);
        await addCalendarEvent(supabase, booking.workspace_id, connection.id, booking, validTimeZone(config.timezone));
      } else await removeCalendarEvent(supabase, booking.workspace_id, connection.id, booking.id);
      await supabase
        .from("crm_bookings").update({ calendar_sync: booking.calendar_sync === "add" ? "added" : "removed" })
        .eq("id", booking.id).eq("calendar_sync", booking.calendar_sync);
      synced += 1;
    } catch (failure) {
      failed.add(booking.workspace_id);
      console.error("Calendar copy will be tried again:", failure instanceof Error ? failure.message : "unknown error");
    }
  }
  return synced;
}

export async function runBookingWorker(supabase: SupabaseClient) {
  const [reminders, calendar] = await Promise.allSettled([sendDueReminders(supabase), syncCalendars(supabase)]);
  for (const result of [reminders, calendar]) if (result.status === "rejected") console.error("Booking worker:", result.reason instanceof Error ? result.reason.message : "unknown error");
  return { reminders: reminders.status === "fulfilled" ? reminders.value : null, calendar: calendar.status === "fulfilled" ? calendar.value : null };
}
