import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: { business_name: "Bob & Sons", ai_enabled: true },
  outbound: 0,
  intake: vi.fn(),
  dispatch: vi.fn(),
  entitled: vi.fn(),
  alert: vi.fn(),
  generate: vi.fn(),
}));

vi.mock("@/lib/integrations/credentials", () => ({ getIntegrationCredentials: async () => ({ values: { auth_token: "token" } }) }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => unknown) => task() }));
vi.mock("@/lib/integrations/webhooks/service-client", () => ({
  createWebhookServiceClient: () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const name of ["select", "eq", "neq"]) chain[name] = () => chain;
      chain.or = async () => ({ data: [{ id: "int", workspace_id: "ws" }], error: null });
      chain.gte = async () => ({ count: mocks.outbound, error: null });
      chain.maybeSingle = async () => ({ data: table === "lead_intakes" ? { thread_id: "thread" } : null, error: null });
      return chain;
    },
  }),
}));
vi.mock("@/lib/leads/intake", () => ({ recordCanonicalLeadIntake: mocks.intake }));
vi.mock("@/lib/omnichannel/dispatch", () => ({ dispatchOmnichannelMessage: mocks.dispatch }));
vi.mock("@/lib/notifications/owner-alerts", () => ({ alertWorkspaceOwners: mocks.alert }));
vi.mock("@/lib/ai/whatsapp-assistant", () => ({ generateAndSendWhatsAppAIResponse: mocks.generate }));
vi.mock("@/lib/ai/telegram-assistant", () => ({
  getWorkspaceBotConfig: async () => ({ config: mocks.config, brandName: "Brand" }),
  billingAlert: () => ({ title: "billing" }),
  unansweredAlert: () => ({ title: "unanswered" }),
}));
vi.mock("@/lib/billing/entitlements", () => {
  class BillingRequiredError extends Error {}
  return { assertWorkspaceEntitlement: mocks.entitled, BillingRequiredError };
});

import { POST as voice } from "@/app/api/webhooks/twilio/voice/route";
import { BillingRequiredError } from "@/lib/billing/entitlements";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { replyToSms } from "@/lib/sms/receptionist";

const URL_ = "https://j10.test/api/webhooks/twilio/voice";
function call(from = "+15551112233", token = "token") {
  const params: Record<string, string> = { CallSid: "CA1", From: from, To: "+15550000001" };
  const data = Object.keys(params).sort().reduce((acc, key) => acc + key + params[key], URL_);
  return voice(new Request(URL_, {
    method: "POST",
    headers: { "x-twilio-signature": createHmac("sha1", token).update(data).digest("base64") },
    body: new URLSearchParams(params).toString(),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("J10_APP_URL", "https://j10.test");
  mocks.config.ai_enabled = true;
  mocks.outbound = 0;
  mocks.intake.mockResolvedValue({ intake_id: "intake" });
  mocks.dispatch.mockResolvedValue({ success: true });
  mocks.entitled.mockResolvedValue({});
  mocks.generate.mockResolvedValue({ deliveryStatus: "sent" });
});

describe("missed-call text-back", () => {
  it("saves the call, texts the caller and says so", async () => {
    const spoken = await (await call()).text();
    expect(spoken).toContain("Bob &amp; Sons missed your call. We sent you a text message");
    expect(mocks.intake.mock.calls[0][1]).toMatchObject({ phone: "+15551112233", message: "Missed call", sourceEventId: "CA1" });
    expect(mocks.dispatch.mock.calls[0][1]).toMatchObject({ workspaceId: "ws", threadId: "thread", channel: "sms", recipient: "+15551112233" });
    expect(mocks.dispatch.mock.calls[0][1].body).toContain("Reply STOP to opt out");
  });

  it("uses one key per caller per day, so repeated calls get one text", async () => {
    await call();
    await call();
    const keys = mocks.dispatch.mock.calls.map((entry) => entry[1].metadata.idempotencyKey);
    expect(new Set(keys).size).toBe(1);
  });

  it("does not claim a text was sent when it failed, and alerts the owner", async () => {
    mocks.dispatch.mockResolvedValue({ success: false });
    expect(await (await call()).text()).not.toContain("sent you a text");
    expect(mocks.alert).toHaveBeenCalledOnce();
  });

  it("sends nothing without an active plan or while the AI is off", async () => {
    mocks.entitled.mockRejectedValueOnce(new BillingRequiredError("no plan", "SUBSCRIPTION_NOT_CONFIGURED"));
    expect(await (await call()).text()).not.toContain("sent you a text");
    mocks.config.ai_enabled = false;
    await call();
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it("never texts hidden numbers, and refuses unsigned requests", async () => {
    expect((await call("anonymous")).status).toBe(200);
    expect((await call("+15550000001")).status).toBe(200);
    expect((await call("+15551112233", "wrong")).status).toBe(403);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });
});

describe("AI text replies", () => {
  const reply = (body: string, threadId: string | null = "thread") =>
    replyToSms(createWebhookServiceClient(), { workspaceId: "ws", integrationId: "int", threadId, fromPhone: "+15551112233", toPhone: "+15550000001", body, messageSid: "SM1" });

  it("answers a text through the SMS channel", async () => {
    await reply("Do you fix leaks?");
    expect(mocks.generate.mock.calls[0][0]).toMatchObject({ channel: "sms", recipientPhone: "+15551112233", inboundWamid: "SM1" });
    expect(mocks.alert).not.toHaveBeenCalled();
  });

  it("stays silent on STOP", async () => {
    await reply("STOP");
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("stops answering after too many replies in an hour and alerts the owner", async () => {
    mocks.outbound = 20;
    await reply("auto-reply");
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.alert).toHaveBeenCalledOnce();
  });

  it("alerts the owner when the reply could not be sent", async () => {
    mocks.generate.mockResolvedValue({ deliveryStatus: "failed", error: "rejected" });
    await reply("Hello?");
    expect(mocks.alert).toHaveBeenCalledOnce();
  });
});
