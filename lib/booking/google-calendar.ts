import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluateIntegrationOAuthTokenLifecycle, readIntegrationOAuthTokenSet, rotateIntegrationOAuthTokenSet } from "@/lib/integrations/oauth/token-lifecycle";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import type { Busy } from "./slots";
import { momentOf, sayWhen } from "./time";

const EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TIMEOUT_MS = 8000;

interface GoogleEvent {
  status?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
  extendedProperties?: { private?: Record<string, string> };
}

/** The workspace's own Google Calendar connection. Another workspace's calendar is never used. */
export async function calendarConnection(supabase: SupabaseClient, workspaceId: string): Promise<{ id: string; working: boolean } | null> {
  const { data, error } = await supabase
    .from("integrations")
    .select("id, status")
    .eq("workspace_id", workspaceId)
    .eq("provider", "google-calendar")
    .in("status", ["connected", "degraded"])
    .maybeSingle();
  if (error) throw new Error("The calendar connection could not be read.");
  return data ? { id: data.id, working: data.status === "connected" } : null;
}

/** Google ended the permission. The owner is told once a day and the Connections page shows it. */
async function needsReconnect(supabase: SupabaseClient, workspaceId: string, connectionId: string) {
  await supabase.from("integrations").update({ status: "degraded", status_reason: "Google ended the permission." }).eq("id", connectionId).eq("workspace_id", workspaceId);
  await alertWorkspaceOwners(supabase, {
    workspaceId,
    type: "booking",
    title: "Connect Google Calendar again",
    message: "Google ended J10's access to your calendar. New bookings wait for your approval until you connect it again.",
    href: "/dashboard/connections",
    dedupeKey: "calendar_reconnect",
  });
}

async function accessToken(supabase: SupabaseClient, workspaceId: string, connectionId: string): Promise<string> {
  const stored = await readIntegrationOAuthTokenSet(supabase, workspaceId, connectionId);
  const life = evaluateIntegrationOAuthTokenLifecycle(stored);
  if (stored && life.status === "valid") return stored.accessToken;
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw new Error("Google sign-in is not set up on the server.");
  if (!stored?.refreshToken) {
    await needsReconnect(supabase, workspaceId, connectionId);
    throw new Error("Google Calendar must be connected again.");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: stored.refreshToken, client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (data.error === "invalid_grant") await needsReconnect(supabase, workspaceId, connectionId);
    throw new Error(`Google did not renew the calendar access (${response.status}).`);
  }
  return (await rotateIntegrationOAuthTokenSet(supabase, workspaceId, connectionId, stored, data)).accessToken;
}

/** Turns calendar events into taken time. Our own bookings are skipped: the database already counts them. */
export function eventsAsBusy(events: GoogleEvent[], zone: string): Busy[] {
  return events.flatMap((event): Busy[] => {
    if (event.status === "cancelled" || event.transparency === "transparent" || event.extendedProperties?.private?.j10_booking) return [];
    if (event.attendees?.some((person) => person.self && person.responseStatus === "declined")) return [];
    if (event.start?.date && event.end?.date) {
      const [start, end] = [momentOf(event.start.date, 0, zone), momentOf(event.end.date, 0, zone)];
      return start && end ? [{ start: +start, end: +end, all: true }] : [];
    }
    const [start, end] = [Date.parse(event.start?.dateTime ?? ""), Date.parse(event.end?.dateTime ?? "")];
    return start < end ? [{ start, end }] : [];
  });
}

/** What the owner's calendar already holds. Throws when it cannot be read, so nobody is promised a time blindly. */
export async function calendarBusy(supabase: SupabaseClient, workspaceId: string, connectionId: string, zone: string, from: Date, to: Date): Promise<Busy[]> {
  const token = await accessToken(supabase, workspaceId, connectionId);
  const events: GoogleEvent[] = [];
  let page = "";
  // Ten pages is 2,500 events in two months.
  for (let count = 0; count < 10; count += 1) {
    const query = new URLSearchParams({
      singleEvents: "true", maxResults: "250", timeMin: from.toISOString(), timeMax: to.toISOString(),
      fields: "nextPageToken,items(status,transparency,start,end,attendees(self,responseStatus),extendedProperties/private)",
      ...(page ? { pageToken: page } : {}),
    });
    const response = await fetch(`${EVENTS}?${query}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!response.ok) throw new Error(`Google Calendar could not be read (${response.status}).`);
    const data = await response.json();
    events.push(...(data.items ?? []));
    page = data.nextPageToken ?? "";
    if (!page) return eventsAsBusy(events, zone);
  }
  throw new Error("This calendar holds too many events to read.");
}

export interface CalendarBooking {
  id: string;
  title: string;
  notes: string | null;
  scheduled_at: string;
  duration_minutes: number;
}

/** Google accepts our own event id, so trying again can never create a second event. */
const eventId = (bookingId: string) => bookingId.replaceAll("-", "");

/** Google shows events in the owner's own time zone setting, which we cannot read. The words let the owner notice a wrong one. */
export function eventNote(booking: Pick<CalendarBooking, "notes" | "scheduled_at">, zone: string | null) {
  return [
    booking.notes,
    zone && `Booked for ${sayWhen(new Date(booking.scheduled_at), zone, "en")}. If your calendar shows another hour, open Google Calendar, Settings, Time zone, and choose yours.`,
    "Booked by J10. Change it in J10, on the Booking page.",
  ].filter(Boolean).join("\n\n");
}

export async function addCalendarEvent(supabase: SupabaseClient, workspaceId: string, connectionId: string, booking: CalendarBooking, zone: string | null) {
  const token = await accessToken(supabase, workspaceId, connectionId);
  const start = new Date(booking.scheduled_at);
  const response = await fetch(EVENTS, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: eventId(booking.id),
      summary: booking.title,
      description: eventNote(booking, zone),
      start: { dateTime: start.toISOString() },
      end: { dateTime: new Date(+start + booking.duration_minutes * 60_000).toISOString() },
      extendedProperties: { private: { j10_booking: booking.id } },
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // 409: an earlier try already saved it.
  if (!response.ok && response.status !== 409) throw new Error(`Google Calendar did not save the event (${response.status}).`);
}

export async function removeCalendarEvent(supabase: SupabaseClient, workspaceId: string, connectionId: string, bookingId: string) {
  const token = await accessToken(supabase, workspaceId, connectionId);
  const response = await fetch(`${EVENTS}/${eventId(bookingId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok && response.status !== 404 && response.status !== 410) throw new Error(`Google Calendar did not remove the event (${response.status}).`);
}
