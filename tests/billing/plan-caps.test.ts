import { beforeEach, describe, expect, it, vi } from "vitest";
import { assertPlanCaps } from "@/lib/billing/plan-caps";

const usage = { conversations: 0, sms_segments: 0, thread_counted: false };
let answer: { data: unknown; error: unknown };
vi.mock("@/lib/integrations/webhooks/service-client", () => ({ createWebhookServiceClient: () => ({ rpc: async () => answer }) }));

const check = (used: Partial<typeof usage>, message: { sms: boolean; conversation: boolean }, planId = "growth") => {
  answer = { data: { ...usage, ...used }, error: null };
  return assertPlanCaps({} as never, { planId } as never, { workspaceId: "w", threadId: "t", ...message });
};
const ai = { sms: false, conversation: true };
const text = { sms: true, conversation: false };

describe("the plan's limits", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

  it("allows 200 conversations and finishes one that already started today", async () => {
    await expect(check({ conversations: 199 }, ai)).resolves.toBeUndefined();
    await expect(check({ conversations: 200 }, ai)).rejects.toThrow("200 AI conversations");
    await expect(check({ conversations: 200, thread_counted: true }, ai)).resolves.toBeUndefined();
  });
  it("allows 500 text segments", async () => {
    await expect(check({ sms_segments: 499 }, text)).resolves.toBeUndefined();
    await expect(check({ sms_segments: 500 }, text)).rejects.toThrow("500 text segments");
    await expect(check({ sms_segments: 500 }, ai)).resolves.toBeUndefined();
  });
  it("leaves older plans alone, and never silences a bot because counting failed", async () => {
    await expect(check({ conversations: 900 }, ai, "business")).resolves.toBeUndefined();
    answer = { data: null, error: { message: "function not found" } };
    await expect(assertPlanCaps({} as never, { planId: "growth" } as never, { workspaceId: "w", ...ai })).resolves.toBeUndefined();
  });
});
