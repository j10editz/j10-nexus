import { describe, expect, it } from "vitest";
import { digestText, estimateCheckIn, reviewAsk } from "@/lib/follow-ups/messages";
import { followUpSettings } from "@/lib/follow-ups/settings";
import { isPoliteHour } from "@/lib/follow-ups/worker";

const zone = "America/New_York";
const link = "https://g.page/r/abc/review";

describe("follow-up settings", () => {
  it("never asks for reviews without a real Google link", () => {
    expect(followUpSettings({ reviews: true })).toEqual({ reviews: false, reviewLink: "", digest: true });
    expect(followUpSettings({ reviews: true, reviewLink: "https://evil.example/review" }).reviews).toBe(false);
    expect(followUpSettings({ reviews: true, reviewLink: link, digest: false })).toEqual({ reviews: true, reviewLink: link, digest: false });
    expect(followUpSettings(null)).toEqual({ reviews: false, reviewLink: "", digest: true });
  });
});

describe("what customers read", () => {
  it("uses a first name only when there is one", () => {
    expect(estimateCheckIn({ business: "Ace", name: "Ana Ruiz", lang: "en", round: 0, channel: "telegram" })).toBe("Hi Ana, this is Ace. Did you get a chance to look at the estimate? Reply here with any questions.");
    expect(estimateCheckIn({ business: "Ace", name: "SMS Client", lang: "en", round: 1, channel: "telegram" })).toMatch(/^Hi, Ace again\./);
  });
  it("says how to stop on a text, in one or two segments", () => {
    for (const lang of ["en", "es"] as const) for (const round of [0, 1]) {
      const text = estimateCheckIn({ business: "Main Street Plumbing", name: "Ana", lang, round, channel: "sms" });
      expect(text).toContain("STOP");
      expect(text.length).toBeLessThan(lang === "en" ? 161 : 200);
    }
    expect(reviewAsk({ link, name: "Ana", lang: "es", channel: "sms" })).toMatch(/^Hola Ana.*STOP/);
    expect(reviewAsk({ link, name: "", lang: "en", channel: "telegram" })).toBe(`Hi, thanks for choosing us. Would you leave us an honest review? It takes a minute: ${link}`);
  });
  it("writes only between 10 AM and 7 PM at the business", () => {
    expect(isPoliteHour(new Date("2026-12-30T14:59:00Z"), zone)).toBe(false);
    expect(isPoliteHour(new Date("2026-12-30T15:00:00Z"), zone)).toBe(true);
    expect(isPoliteHour(new Date("2026-12-31T00:00:00Z"), zone)).toBe(false);
  });
});

describe("the morning summary", () => {
  const quiet = { visits: 0, first_visit: null, new_customers: 0, messages: 0, booked: 0, to_approve: 0, waiting: 0, not_closed: 0 };
  it("stays silent on a quiet day, even with old work open", () => {
    expect(digestText(quiet, zone)).toBeNull();
    expect(digestText({ ...quiet, waiting: 3, not_closed: 2 }, zone)).toBeNull();
  });
  it("says today, yesterday and what waits", () => {
    expect(digestText({ visits: 1, first_visit: "2026-12-30T14:00:00Z", new_customers: 2, messages: 9, booked: 1, to_approve: 1, waiting: 0, not_closed: 2 }, zone)).toEqual({
      title: "Good morning. 1 booking today",
      message: "Today: 1 booking, first at 9:00 AM.\nYesterday: 2 new customers, 9 messages, 1 new booking.\nWaiting for you: 1 booking to approve, 2 past bookings to mark done.",
    });
  });
});
