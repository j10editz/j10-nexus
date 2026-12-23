import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ context: vi.fn(), store: vi.fn(), update: vi.fn(), create: vi.fn() }));

vi.mock("@/lib/workspaces/server", () => ({ getActiveWorkspaceContext: mocks.context }));
vi.mock("@/lib/integrations/credentials", () => ({ storeIntegrationCredentials: mocks.store }));
vi.mock("@/lib/integrations/database", () => ({
  getIntegrationConnectionByProvider: async () => null,
  createIntegrationConnection: mocks.create,
}));
vi.mock("@/lib/auth", () => ({
  createAdminSupabaseClient: () => ({
    from: () => ({
      update: (values: unknown) => (mocks.update(values), { eq: () => ({ eq: async () => ({ error: null }) }) }),
    }),
  }),
}));

import { POST } from "@/app/api/integrations/twilio/connect/route";

const authToken = "b".repeat(32);
const connect = () =>
  POST(new Request("https://j10.test/api/integrations/twilio/connect", {
    method: "POST",
    body: JSON.stringify({ accountSid: `AC${"a".repeat(32)}`, authToken, phoneNumber: "+1 (555) 000-0001" }),
  }));
const twilioOwns = (numbers: string[], status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () =>
    Response.json({ incoming_phone_numbers: numbers.map((phone_number) => ({ phone_number })) }, { status })));

describe("Twilio setup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("J10_APP_URL", "https://j10.test");
    mocks.context.mockResolvedValue({ workspace: { id: "ws_a" }, user: { id: "u" }, membership: { role: "owner" } });
    mocks.create.mockResolvedValue({ id: "int_a" });
  });

  it("saves the token in the vault and binds the verified number", async () => {
    twilioOwns(["+15550000001"]);
    const response = await connect();
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain(authToken);
    expect(mocks.store.mock.calls[0][2].values.auth_token).toBe(authToken);
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "connected", external_account_id: "+15550000001" }),
    );
    expect(JSON.stringify(mocks.update.mock.calls)).not.toContain(authToken);
  });

  it.each([
    ["a number the account does not own", 200],
    ["a wrong token", 401],
  ])("saves nothing for %s", async (_, status) => {
    twilioOwns([], status);
    expect((await connect()).status).toBe(422);
    expect(mocks.store).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses members who are not admins", async () => {
    mocks.context.mockResolvedValue({ workspace: { id: "ws_a" }, user: { id: "u" }, membership: { role: "agent" } });
    expect((await connect()).status).toBe(403);
  });
});
