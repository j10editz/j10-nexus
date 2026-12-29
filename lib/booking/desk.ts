import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BotConfiguration } from "@/lib/ai/telegram-assistant";
import { validTimeZone } from "@/lib/ai/clock";
import { redactPii } from "@/lib/ai/gemini-text";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { bookingTurn, realName, type BookingDesk, type BookingRequest, type BookingState } from "./flow";
import { calendarBusy, calendarConnection } from "./google-calendar";
import { bookingSettings } from "./settings";
import { busiest, type Busy } from "./slots";
import { DAY_MS, sayWhen, type Lang } from "./time";

const OPEN = ["pending", "scheduled"];

/** Booking works once it is switched on and the business has a time zone. */
export function bookingFor(config: Pick<BotConfiguration, "timezone" | "booking">) {
  const settings = bookingSettings(config.booking);
  const zone = validTimeZone(config.timezone);
  return settings.enabled && zone ? { settings, zone } : null;
}

/** Bookings that take a place between two times. */
async function bookedTimes(supabase: SupabaseClient, workspaceId: string, from: Date, to: Date): Promise<Busy[]> {
  const found: Busy[] = [];
  // Read in pages: a database reply stops at 1,000 rows, and a missing one would be a double booking.
  for (let page = 0; ; page += 1) {
    const { data, error } = await supabase
      .from("crm_bookings")
      .select("scheduled_at, duration_minutes")
      .eq("workspace_id", workspaceId)
      .in("status", OPEN)
      .gte("scheduled_at", new Date(+from - DAY_MS).toISOString())
      .lt("scheduled_at", to.toISOString())
      .order("scheduled_at")
      .order("id")
      .range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(`The schedule could not be read: ${error.message}`);
    found.push(...data.map((row) => ({ start: Date.parse(row.scheduled_at), end: Date.parse(row.scheduled_at) + row.duration_minutes * 60_000 })));
    if (data.length < 1000) return found;
  }
}

/** Takes a time in one database step. Null when it is full. */
export async function reserveBooking(
  supabase: SupabaseClient,
  input: { workspaceId: string; at: Date; minutes: number; capacity: number; booking: Record<string, unknown>; replace?: string },
): Promise<string | null> {
  const { data, error } = await supabase.rpc("reserve_booking", {
    p_workspace_id: input.workspaceId,
    p_starts_at: input.at.toISOString(),
    p_minutes: input.minutes,
    p_capacity: input.capacity,
    p_booking: input.booking,
    p_replace: input.replace ?? null,
  });
  if (error) throw new Error(`The booking could not be saved: ${error.message}`);
  return data ?? null;
}

interface Chat {
  supabase: SupabaseClient;
  workspaceId: string;
  threadId: string;
  contactId?: string | null;
  config: BotConfiguration;
  /** The provider's id of the customer's message. */
  messageKey: string;
  /** A website visitor can type anybody's number, so they only see what was booked in their own chat. */
  thisChatOnly?: boolean;
}

function realDesk(chat: Chat, settings: ReturnType<typeof bookingSettings>, zone: string): BookingDesk {
  const { supabase, workspaceId, threadId, contactId } = chat;
  /** Null: no calendar connected. "unreadable": connected, but Google did not answer. */
  let outside: Busy[] | null | "unreadable" = null;
  let read: [from: number, to: number] | null = null;
  const readOutside = async (from: Date, to: Date) => {
    if (read && read[0] <= +from && read[1] >= +to) return outside;
    read = [+from, +to];
    try {
      const connection = await calendarConnection(supabase, workspaceId);
      outside = !connection ? null : connection.working ? await calendarBusy(supabase, workspaceId, connection.id, zone, from, to) : "unreadable";
    } catch (error) {
      console.error("Google Calendar was not read:", error instanceof Error ? error.message : "unknown error");
      outside = "unreadable";
    }
    return outside;
  };

  return {
    async busy(from, to) {
      const [booked, calendar] = await Promise.all([bookedTimes(supabase, workspaceId, from, to), readOutside(from, to)]);
      return [...booked, ...(Array.isArray(calendar) ? calendar : [])];
    },
    async reserve(request) {
      const end = +request.at + request.minutes * 60_000;
      // Read again: the owner may have added something since the time was offered.
      read = null;
      const calendar = await readOutside(request.at, new Date(end));
      const taken = Array.isArray(calendar) ? busiest(calendar, +request.at, end) : 0;
      if (taken >= settings.capacity) return "full";
      // A moved booking keeps its name, address and notes.
      const { data: old, error } = request.replace
        ? await supabase.from("crm_bookings").select("title, notes, status, metadata").eq("id", request.replace).eq("workspace_id", workspaceId).maybeSingle()
        : { data: null, error: null };
      if (error) throw new Error(`The booking to move could not be read: ${error.message}`);
      const pending = settings.approveFirst || calendar === "unreadable";
      const confirmed = old?.status === "scheduled" || old?.metadata?.confirmed === true;
      const id = await reserveBooking(supabase, {
        workspaceId, at: request.at, minutes: request.minutes, capacity: settings.capacity - taken, replace: request.replace,
        booking: {
          contact_id: contactId ?? null, thread_id: threadId, status: pending ? "pending" : "scheduled",
          title: old?.title ?? [request.service || (request.lang === "es" ? "Cita" : "Appointment"), request.name].filter(Boolean).join(", ").slice(0, 200),
          notes: request.detail || old?.notes || null,
          metadata: { source: "chat", lang: request.lang, service: request.service, name: request.name || old?.metadata?.name, ...(confirmed ? { confirmed } : {}), request_key: `${threadId}:${chat.messageKey}` },
        },
      });
      if (!id) return "full";
      await saveName(chat, request);
      await alertWorkspaceOwners(supabase, {
        workspaceId,
        type: "booking",
        title: pending ? "A booking needs your approval" : request.replace ? "A booking was moved" : "New booking",
        message: `${request.service || "Appointment"}, ${sayWhen(request.at, zone, "en")}. Open Booking to see it.`,
        href: "/dashboard/booking",
        needsAttention: pending,
        dedupeKey: `booking:${id}`,
      });
      return pending ? "pending" : "booked";
    },
    async upcoming() {
      let query = supabase
        .from("crm_bookings")
        .select("id, title, scheduled_at, duration_minutes, status, metadata")
        .eq("workspace_id", workspaceId)
        .in("status", OPEN)
        .gt("scheduled_at", new Date().toISOString())
        .order("scheduled_at")
        .limit(9);
      query = contactId && !chat.thisChatOnly ? query.or(`thread_id.eq.${threadId},contact_id.eq.${contactId}`) : query.eq("thread_id", threadId);
      const { data, error } = await query;
      if (error) throw new Error(`The customer's bookings could not be read: ${error.message}`);
      return data.map((row) => ({ id: row.id, title: row.title, service: row.metadata?.service || row.title, at: new Date(row.scheduled_at), minutes: row.duration_minutes, confirmed: row.status === "scheduled" || row.metadata?.confirmed === true }));
    },
    async cancel(id) {
      const { data, error } = await supabase
        .from("crm_bookings")
        .update({ status: "canceled", updated_at: new Date().toISOString() })
        .eq("workspace_id", workspaceId)
        .eq("id", id)
        .in("status", OPEN)
        .gt("scheduled_at", new Date().toISOString())
        .select("title, scheduled_at, metadata")
        .maybeSingle();
      if (error) throw new Error(`The booking could not be canceled: ${error.message}`);
      if (!data) return false;
      await alertWorkspaceOwners(supabase, {
        workspaceId,
        type: "booking",
        title: "A customer canceled",
        message: `${data.metadata?.service || "Appointment"}, ${sayWhen(new Date(data.scheduled_at), zone, "en")}. That time is free again.`,
        href: "/dashboard/booking",
        dedupeKey: `booking_canceled:${id}`,
      });
      return true;
    },
  };
}

/** Fills in a missing name. A name the business already has is never changed. */
async function saveName({ supabase, workspaceId, contactId }: Chat, request: BookingRequest) {
  if (!contactId || !request.name) return;
  const { data } = await supabase.from("contacts").select("name").eq("id", contactId).eq("workspace_id", workspaceId).maybeSingle();
  if (data && !realName(data.name ?? "")) await supabase.from("contacts").update({ name: request.name }).eq("id", contactId).eq("workspace_id", workspaceId);
}

/**
 * Lets the booking system answer first. Null: the message is not about booking.
 * The place in the conversation is saved before the reply goes out, so a retry repeats the same answer.
 */
export async function bookingReply(chat: Chat, text: string): Promise<string | null> {
  const on = bookingFor(chat.config);
  if (!on) return null;
  const { supabase, workspaceId, threadId, contactId, config } = chat;

  const [{ data: thread, error }, { data: contact }] = await Promise.all([
    supabase.from("inbox_threads").select("metadata").eq("id", threadId).eq("workspace_id", workspaceId).maybeSingle(),
    contactId ? supabase.from("contacts").select("name").eq("id", contactId).eq("workspace_id", workspaceId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (error) throw new Error("The conversation could not be read.");
  const saved = (thread?.metadata?.booking ?? null) as (Partial<BookingState> & { key?: string; reply?: string }) | null;
  if (saved?.key === chat.messageKey && saved.reply) return saved.reply;

  const result = await bookingTurn({
    text, ...on, now: new Date(), services: config.services ?? [], industry: config.industry, contactName: contact?.name ?? "",
    state: saved?.step ? (saved as BookingState) : null, desk: realDesk(chat, on.settings, on.zone),
  });
  if (!result) return null;

  if (result.danger) {
    await alertWorkspaceOwners(supabase, {
      workspaceId, type: "handoff", title: "A customer may be in danger",
      message: "A customer described an emergency. J10 told them to call 911. Open your inbox now.", dedupeKey: `danger:${threadId}`, dedupeHours: 1,
    });
  }
  // Read again just before saving: the owner may have changed something on this chat meanwhile.
  const { data: latest } = await supabase.from("inbox_threads").select("metadata").eq("id", threadId).eq("workspace_id", workspaceId).maybeSingle();
  const { error: notSaved } = await supabase
    .from("inbox_threads")
    .update({ metadata: { ...(latest?.metadata ?? {}), booking: { ...(result.state ?? {}), key: chat.messageKey, reply: result.reply } } })
    .eq("id", threadId)
    .eq("workspace_id", workspaceId);
  if (notSaved) throw new Error("The booking conversation could not be saved.");
  return result.reply;
}

/** The simulator: real hours and real free times, but nothing is saved and nobody is told. */
export async function tryBooking(supabase: SupabaseClient, workspaceId: string, config: BotConfiguration, text: string, state: BookingState | null) {
  const on = bookingFor(config);
  if (!on) return null;
  const chat: Chat = { supabase, workspaceId, threadId: "", config, messageKey: "" };
  const desk = realDesk(chat, on.settings, on.zone);
  return bookingTurn({
    text, ...on, now: new Date(), services: config.services ?? [], industry: config.industry, contactName: "", state,
    desk: { busy: desk.busy, reserve: async () => (on.settings.approveFirst ? "pending" : "booked"), upcoming: async () => [], cancel: async () => true },
  });
}

/**
 * The messages the AI may read. A booking holds names and addresses, so our booking
 * replies, and what the customer wrote right after them, stay here.
 */
export function withoutBookings<T extends { direction: string; metadata?: Record<string, unknown> | null }>(messages: T[]): T[] {
  return messages.filter((message, index) => {
    if (message.metadata?.booking === true) return false;
    if (message.direction !== "inbound") return true;
    const before = messages.slice(0, index).findLast((earlier) => earlier.direction === "outbound");
    const answersBooking = before?.metadata?.booking === true;
    const after = messages.slice(index + 1).find((later) => later.direction === "outbound");
    return !answersBooking && after?.metadata?.booking !== true;
  });
}

const NAME_WORD = /\p{L}{2,}/gu;
/** Removes the customer's own name and street address on top of the usual contact details. */
export function redactCustomer(text: string, name?: string | null) {
  let safe = redactPii(text)
    .replace(/\b\d{1,6}\s+(?:[NSEW]\.?\s+|(?:north|south|east|west)\s+)?(?:[\p{L}\d'.-]+\s+){0,3}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|place|pl|way|terrace|ter|circle|cir|parkway|pkwy|highway|hwy|trail)\b\.?(?:,?\s*(?:apt|unit|suite|ste|#)\s*[\w-]+)?/giu, "[address removed]")
    .replace(/\b(?:calle|avenida|carrera|carretera)\s+[\p{L}\d][\p{L}\d\s.#-]{0,40}?\d+/giu, "[address removed]")
    .replace(/\b(my name is|i am called|me llamo|mi nombre es)\s+\p{L}+(?:\s+\p{Lu}\p{L}+)?/giu, "$1 [name removed]");
  for (const word of realName(name ?? "").match(NAME_WORD) ?? []) {
    if (word.length > 2) safe = safe.replace(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, "giu"), "[name removed]");
  }
  return safe;
}

export type { BookingState, Lang };
