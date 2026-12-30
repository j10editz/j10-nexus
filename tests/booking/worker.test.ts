import { describe, expect, it } from "vitest";
import { redactCustomer, withoutBookings } from "@/lib/booking/desk";
import { eventNote, eventsAsBusy } from "@/lib/booking/google-calendar";
import { dueReminder } from "@/lib/booking/worker";
import { industryPrompt } from "@/lib/industries/packs";

const zone = "America/New_York";
const row = (scheduled_at: string, created_at = "2026-12-20T12:00:00Z", rest = {}) => ({ scheduled_at, created_at, day_reminder_at: null, hour_reminder_at: null, ...rest });

describe("when a reminder is due", () => {
  // 3 PM in New York on Thursday
  const visit = "2026-12-31T20:00:00Z";
  it.each([
    ["two days before", "2026-12-29T20:00:00Z", null],
    ["a day before", "2026-12-30T20:01:00Z", "day"],
    ["two hours before", "2026-12-31T18:01:00Z", "hour"],
    ["ten minutes before", "2026-12-31T19:50:00Z", null],
    ["after it", "2026-12-31T21:00:00Z", null],
  ])("%s", (_, now, due) => expect(dueReminder(row(visit), zone, new Date(now))).toBe(due));

  it("never wakes anybody up", () => {
    const early = row("2026-12-31T12:00:00Z");
    expect(dueReminder(early, zone, new Date("2026-12-30T12:30:00Z"))).toBeNull();
    expect(dueReminder(early, zone, new Date("2026-12-30T13:00:00Z"))).toBe("day");
    expect(dueReminder(early, zone, new Date("2026-12-31T10:30:00Z"))).toBeNull();
  });
  it("sends each one once, and none right after booking", () => {
    expect(dueReminder(row(visit, undefined, { day_reminder_at: "x" }), zone, new Date("2026-12-30T20:01:00Z"))).toBeNull();
    expect(dueReminder(row(visit, "2026-12-30T20:00:00Z"), zone, new Date("2026-12-30T20:01:00Z"))).toBeNull();
    expect(dueReminder(row(visit, "2026-12-31T17:00:00Z"), zone, new Date("2026-12-31T18:01:00Z"))).toBeNull();
  });
});

describe("the owner's Google Calendar", () => {
  it("blocks real events and skips free, declined, canceled and our own", () => {
    const time = { start: { dateTime: "2026-12-31T15:00:00Z" }, end: { dateTime: "2026-12-31T16:00:00Z" } };
    expect(eventsAsBusy([
      time,
      { ...time, transparency: "transparent" },
      { ...time, status: "cancelled" },
      { ...time, attendees: [{ self: true, responseStatus: "declined" }] },
      { ...time, extendedProperties: { private: { j10_booking: "x" } } },
    ], zone)).toHaveLength(1);
    expect(eventsAsBusy([{ start: { date: "2026-12-31" }, end: { date: "2027-01-01" } }], zone)).toEqual([
      { start: Date.parse("2026-12-31T05:00:00Z"), end: Date.parse("2027-01-01T05:00:00Z"), all: true },
    ]);
  });
});

describe("a booking copied to Google Calendar", () => {
  const visit = { notes: "Side door", scheduled_at: "2026-12-31T19:00:00Z" };
  it("says its time in words, so a wrong time zone in Google is noticed", () => {
    expect(eventNote(visit, zone)).toMatch(/^Side door\n\nBooked for Thu, Dec 31 at 2:00 PM\. If your calendar shows another hour/);
    expect(eventNote({ ...visit, notes: null }, "America/Los_Angeles")).toMatch(/^Booked for Thu, Dec 31 at 11:00 AM\./);
  });
  it("says no time when the business has no time zone", () => {
    expect(eventNote(visit, null)).toBe("Side door\n\nBooked by J10. Change it in J10, on the Booking page.");
  });
});

describe("what the AI never sees", () => {
  it("drops the booking part of a conversation", () => {
    const booking = { booking: true };
    const messages = [
      { direction: "inbound", content: "What are your prices?" },
      { direction: "outbound", content: "From $50." },
      { direction: "inbound", content: "Book me tomorrow at 3" },
      { direction: "outbound", content: "What is the address?", metadata: booking },
      { direction: "inbound", content: "12 Oak St" },
      { direction: "outbound", content: "Booked for Joe", metadata: booking },
      { direction: "inbound", content: "thanks" },
      { direction: "outbound", content: "You're welcome" },
      { direction: "inbound", content: "Do you take cards?" },
    ];
    expect(withoutBookings(messages).map((message) => message.content)).toEqual(["What are your prices?", "From $50.", "You're welcome", "Do you take cards?"]);
  });

  it("removes names and street addresses on top of phone and email", () => {
    const safe = redactCustomer("I'm Maria Lopez at 1420 NW Oak Tree Ave apt 5, call 305-555-0100. My name is Ana Ruiz", "Maria Lopez");
    for (const secret of ["Maria", "Lopez", "1420", "Oak", "0100", "Ana", "Ruiz"]) expect(safe).not.toContain(secret);
    expect(redactCustomer("Vivo en la calle Ocho 1200", "")).not.toContain("1200");
    expect(redactCustomer("I need 2 haircuts on Saturday at 3", "SMS Client")).toBe("I need 2 haircuts on Saturday at 3");
  });

  it("is told it cannot see the schedule", () => {
    expect(industryPrompt("salon", true)).toContain("never say a time is free, booked, moved or canceled");
    expect(industryPrompt("salon")).toContain("cannot confirm an appointment");
  });
});
