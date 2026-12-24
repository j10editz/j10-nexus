import { afterEach, describe, expect, it, vi } from "vitest";
import { clockPrompt, validTimeZone } from "@/lib/ai/clock";
import { wantsPerson } from "@/lib/ai/person-request";
import { fixedReply, plainMessage } from "@/lib/ai/telegram-assistant";
import { reportProblem } from "@/lib/health/problem-alert";

describe("the bot's clock", () => {
  // 03:30 UTC on Dec 25 is still the evening of Dec 24 in New York.
  const now = new Date("2026-12-25T03:30:00Z");

  it("uses the business's own day, not the server's", () => {
    const text = clockPrompt("America/New_York", now);
    expect(text).toContain("Thursday, December 24, 2026");
    expect(text).toContain("10:30 PM");
    expect(text).toContain("Today is Thu, Dec 24, tomorrow is Fri, Dec 25.");
  });

  it("does not skip or repeat a day when the clocks change", () => {
    const text = clockPrompt("America/New_York", new Date("2026-03-07T17:00:00Z"));
    expect(text).toContain("Today is Sat, Mar 7, tomorrow is Sun, Mar 8.");
    expect(text).toContain("Mon, Mar 9; Tue, Mar 10");
  });

  it.each(["", undefined, "Not/AZone"])("does not guess whether it is open without a time zone (%s)", (zone) => {
    expect(validTimeZone(zone)).toBeNull();
    expect(clockPrompt(zone, now)).toContain("Never say whether the business is open");
  });
});

describe("asking for a person", () => {
  it.each(["Human", "/agent", "Can I talk to a real person?", "let me speak with your manager", "I need to speak to someone", "Quiero hablar con una persona", "je veux parler à quelqu'un"])("understands: %s", (text) => {
    expect(wantsPerson(text)).toBe(true);
  });
  it.each(["How much for one person?", "Table for a person with allergies", "Is the agent fee included?", "Do you sell human hair wigs?", "Book me tomorrow"])("does not pause the bot for: %s", (text) => {
    expect(wantsPerson(text)).toBe(false);
  });
});

describe("no commands to learn", () => {
  const config = { business_name: "Glow Studio" } as never;
  it("greets without a command list", () => {
    const greeting = fixedReply("/start", config, "Glow")!;
    expect(greeting).toContain("Glow Studio");
    expect(greeting).not.toMatch(/\/(book|human|agent|services|contact|help)/);
  });
  it.each(["/book", "/services", "/contact"])("treats %s as a normal message", (command) => {
    expect(fixedReply(command, config, "Glow")).toBeNull();
    expect(plainMessage(command)).toBe(command.slice(1));
  });
});

describe("problem alerts", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("tells the team once, without customer details or keys", async () => {
    const send = vi.fn(async (..._: [string, RequestInit?]) => Response.json({ ok: true }));
    vi.stubGlobal("fetch", send);
    await reportProblem("test", new Error("x"));
    expect(send).not.toHaveBeenCalled();

    vi.stubEnv("TELEGRAM_BOT_TOKEN", "token");
    vi.stubEnv("J10_ALERT_CHAT_ID", "42");
    vi.stubEnv("VERCEL_ENV", "production");
    const error = new Error("failed for ana@example.test +1 555 123 4567 at https://x.test/?key=abc key AIzaSyA1234567890abcdefghij");
    await reportProblem("test", error);
    await reportProblem("test", error);
    expect(send).toHaveBeenCalledTimes(1);
    const body = String(send.mock.calls[0][1]?.body);
    expect(body).toContain("Where: test");
    expect(body).not.toMatch(/ana@|4567|x\.test|AIza/);
  });
});
