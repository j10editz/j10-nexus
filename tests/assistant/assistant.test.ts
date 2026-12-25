import { describe, expect, it } from "vitest";
import { describeTask } from "../../lib/assistant/activity";
import { answerFromRecords, nextQuestion, setupSteps, type AssistantSnapshot } from "../../lib/assistant/answer";
import { answerPublicQuestion } from "../../lib/marketing/public-faq";
import { normalizeReviewLink, reviewRequest } from "../../lib/marketing/review-request";

const empty: AssistantSnapshot = { channels: [], hasServices: false, hasHours: false, waiting: 0, newLeads: 0, upcoming: [], usage: null };
const ready: AssistantSnapshot = { ...empty, channels: ["Telegram"], hasServices: true, hasHours: true };

describe("dashboard assistant", () => {
  it("asks about waiting customers first, then about missing setup, then nothing", () => {
    expect(nextQuestion({ ...empty, waiting: 2 })?.link?.href).toBe("/dashboard/inbox");
    expect(nextQuestion(empty)?.text).toContain("services");
    expect(nextQuestion(ready)).toBeNull();
    expect(setupSteps(ready).every((step) => step.done)).toBe(true);
  });

  it("answers with the business's own numbers", () => {
    expect(answerFromRecords("Any unread messages?", { ...ready, waiting: 1 })?.text).toBe("1 conversation has unread messages.");
    expect(answerFromRecords("New leads", { ...ready, newLeads: 4 })?.text).toBe("4 new contacts in the last 7 days.");
    expect(answerFromRecords("How many messages have I used?", { ...ready, usage: { conversations: 25, smsSegments: 90 } })?.text).toContain("25 of 200 AI conversations and 90 of 500 text segments");
    const jobs = answerFromRecords("Upcoming jobs", { ...ready, upcoming: [{ title: "Water heater", at: "2026-12-28T20:00:00Z" }] }, "America/New_York");
    expect(jobs?.text).toContain("3:00 PM: Water heater");
  });

  it("says what each service needs", () => {
    expect(answerFromRecords("Does missed call text back work?", ready)?.text).toContain("once your text number is active");
    expect(answerFromRecords("Can you send a reminder?", ready)?.text).toContain("a day and two hours before");
  });

  it("knows its CEO and how data is protected", () => {
    for (const question of ["whos the ceo?", "who is the founder", "who made you... who built J10?"]) {
      expect(answerFromRecords(question, ready)?.text).toContain("Jeefthe Richeder Osne");
      expect(answerPublicQuestion(question)).toContain("Jeefthe Richeder Osne");
    }
    expect(answerFromRecords("is this safe?", ready)?.text).toContain("encrypted");
    expect(answerPublicQuestion("founding price?")).toContain("$199");
  });

  it("refuses secrets and leaves unknown questions open", () => {
    expect(answerFromRecords("here is my api key", ready)?.text).toContain("Never paste");
    expect(answerFromRecords("tell me a joke", ready)).toBeNull();
  });

  it("shows the mascot only for real work on our own site", () => {
    const origin = "https://app.test";
    expect(describeTask("/api/inbox/reply", "POST", origin)?.mood).toBe("run");
    expect(describeTask("/api/bot/test", "POST", origin)?.mood).toBe("think");
    expect(describeTask("/api/inbox", "GET", origin)).toBeNull();
    expect(describeTask("/api/assistant", "POST", origin)).toBeNull();
    expect(describeTask("https://other.test/api/inbox", "POST", origin)).toBeNull();
  });
});

describe("review requests", () => {
  it("accepts only secure Google links", () => {
    expect(normalizeReviewLink(" https://g.page/r/abc/review ")).toBe("https://g.page/r/abc/review");
    expect(normalizeReviewLink("https://search.google.com/local/writereview?placeid=x")).toContain("placeid=x");
    for (const bad of ["http://g.page/r/abc", "https://g.page.evil.com/r", "https://notgoogle.com/x", "javascript:alert(1)", ""]) {
      expect(normalizeReviewLink(bad)).toBeNull();
    }
  });

  it("writes a neutral request in both languages", () => {
    const link = "https://g.page/r/abc/review";
    expect(reviewRequest({ link, name: "Maria" })).toContain("Hi Maria, thanks");
    expect(reviewRequest({ link, spanish: true })).toContain("reseña honesta");
  });
});
