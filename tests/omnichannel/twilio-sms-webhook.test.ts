import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const URL_ = "https://j10.test/api/webhooks/twilio/sms";
const connections = [
  { id: "int_a", workspace_id: "ws_a", number: "+15550000001", token: "token_a" },
  { id: "int_b", workspace_id: "ws_b", number: "+15550000002", token: "token_b" },
  // A workspace claiming a number it does not own.
  { id: "int_c", workspace_id: "ws_c", number: "+15550000002", token: "token_c" },
  // A stale connection whose saved keys can no longer be read.
  { id: "int_d", workspace_id: "ws_d", number: "+15550000002", token: "" },
];
const dispatch = vi.hoisted(() => vi.fn());

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/sms/receptionist", () => ({ replyToSms: vi.fn() }));
vi.mock("@/lib/omnichannel/dispatcher", () => ({ dispatchTwilioInboundMessage: dispatch }));
vi.mock("@/lib/integrations/credentials", () => ({
  getIntegrationCredentials: async (_: unknown, workspaceId: string, id: string) => {
    const token = connections.find((c) => c.id === id && c.workspace_id === workspaceId)!.token;
    if (!token) throw new Error("unreadable credentials");
    return { values: { auth_token: token } };
  },
}));
vi.mock("@/lib/integrations/webhooks/service-client", () => ({
  createWebhookServiceClient: () => {
    const query = {
      select: () => query,
      eq: () => query,
      or: async (filter: string) => ({
        data: connections.filter((c) => filter.split(",").includes(`external_account_id.eq.${c.number}`)),
        error: null,
      }),
    };
    return { from: () => query };
  },
}));

import { POST } from "@/app/api/webhooks/twilio/sms/route";

function sms(to: string, token: string | null) {
  const params: Record<string, string> = { MessageSid: "SM1", From: "+15551112233", To: to, Body: "Hi, any openings?" };
  const data = Object.keys(params).sort().reduce((acc, key) => acc + key + params[key], URL_);
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  if (token) headers["X-Twilio-Signature"] = createHmac("sha1", token).update(data).digest("base64");
  return POST(new Request(URL_, { method: "POST", headers, body: new URLSearchParams(params).toString() }));
}

describe("Twilio inbound SMS webhook", () => {
  beforeEach(() => {
    vi.stubEnv("J10_APP_URL", "https://j10.test");
    dispatch.mockReset().mockResolvedValue({ threadId: "thread_1" });
  });

  it("routes to the workspace that owns the To number", async () => {
    expect((await sms("+15550000002", "token_b")).status).toBe(200);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][1]).toMatchObject({ workspaceId: "ws_b", integrationId: "int_b" });
  });

  it.each([["wrong", "not_the_token"], ["another workspace's", "token_a"], ["missing", null]])(
    "rejects a %s signature",
    async (_, token) => {
      expect((await sms("+15550000002", token)).status).toBe(403);
      expect(dispatch).not.toHaveBeenCalled();
    },
  );

  it("rejects an unknown number", async () => {
    expect((await sms("+15559999999", "token_a")).status).toBe(404);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
