import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ keys: vi.fn() }));
vi.mock("@/lib/integrations/credentials", () => ({ getIntegrationCredentials: mocks.keys }));
vi.mock("@/lib/integrations/webhooks/service-client", () => ({ createWebhookServiceClient: () => ({}) }));

import { resolveWorkspaceChannelCredentials, sendChannelProviderMessage } from "@/lib/omnichannel/dispatch";

const connected = (provider: string, public_configuration = {}) =>
  ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: async () => ({
            data: [{ id: "i", provider, credential_reference: "v", public_configuration }],
            error: null,
          }),
        }),
      }),
    }),
  }) as never;

describe("channel credentials", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the keys the business saved in the vault", async () => {
    mocks.keys.mockResolvedValue({ values: { account_sid: "AC1", auth_token: "t", phone_number: "+1555" } });
    const { credentials, isSharedPlatform } = await resolveWorkspaceChannelCredentials(connected("twilio"), "w", "sms");
    expect(isSharedPlatform).toBe(false);
    expect(credentials).toMatchObject({ twilioAccountSid: "AC1", twilioAuthToken: "t", twilioFromPhone: "+1555" });
  });

  it("never borrows the platform account when the saved keys cannot be read", async () => {
    vi.stubEnv("TWILIO_ACCOUNT_SID", "platform");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "platform");
    vi.stubEnv("TWILIO_FROM_PHONE", "+1000");
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.keys.mockRejectedValue(new Error("nope"));
    const { credentials, isSharedPlatform } = await resolveWorkspaceChannelCredentials(connected("twilio"), "w", "sms");
    expect(isSharedPlatform).toBe(false);
    const result = await sendChannelProviderMessage({ channel: "sms", recipient: "+1", body: "x", credentials });
    expect(result.status).toBe("unavailable");
  });

  it("sends 360dialog messages to 360dialog, not Meta", async () => {
    const request = vi.fn(async (..._args: [string, RequestInit]) => Response.json({ messages: [{ id: "m" }] }));
    vi.stubGlobal("fetch", request);
    mocks.keys.mockResolvedValue({ values: { api_key: "k" } });
    const { credentials } = await resolveWorkspaceChannelCredentials(
      connected("whatsapp", { transport: "360dialog" }), "w", "whatsapp",
    );
    const result = await sendChannelProviderMessage({ channel: "whatsapp", recipient: "+1 555", body: "x", credentials });
    expect(result.status).toBe("sent");
    expect(request.mock.calls[0][0]).toBe("https://waba-v2.360dialog.io/messages");
    expect(request.mock.calls[0][1].headers).toMatchObject({ "D360-API-KEY": "k" });
  });
});
