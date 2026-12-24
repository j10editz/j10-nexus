import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  shared: false,
  send: vi.fn(),
  reserve: vi.fn(),
  release: vi.fn(),
  tables: {} as Record<string, unknown[]>,
  updates: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/omnichannel/dispatch", () => ({
  credentialReader: (client: unknown) => client,
  resolveChannelBillableMetric: () => "sms_outbound",
  resolveWorkspaceChannelCredentials: async () => ({ credentials: {}, isSharedPlatform: mocks.shared }),
  sendChannelProviderMessage: mocks.send,
}));
vi.mock("@/lib/billing/entitlements", () => ({
  BillingRequiredError: class BillingRequiredError extends Error {},
  reserveWorkspaceQuota: mocks.reserve,
  releaseWorkspaceQuota: mocks.release,
}));

import { runCampaign } from "@/lib/marketing/broadcast";

let campaign: Record<string, unknown> | null;

const supabase = {
  from(table: string) {
    let update: Record<string, unknown> | null = null;
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "in", "gte", "lte", "order", "range", "limit", "insert"]) chain[name] = () => chain;
    chain.update = (values: Record<string, unknown>) => {
      update = values;
      return chain;
    };
    const finish = async () => {
      if (!campaign) return { data: null, error: null };
      Object.assign(campaign, update);
      mocks.updates.push({ ...update });
      return { data: { ...campaign }, error: null };
    };
    chain.maybeSingle = finish;
    chain.single = finish;
    chain.then = (resolve: (value: unknown) => unknown) => resolve({ data: mocks.tables[table] ?? [], error: null });
    return chain;
  },
} as never;

const consent = (contact_id: string, status: string) => ({ status, intake: { contact_id } });
const run = () => runCampaign(supabase, { workspaceId: "w", campaignId: "c" });

describe("campaign sending", () => {
  beforeEach(() => {
    mocks.shared = false;
    mocks.updates = [];
    mocks.send.mockReset().mockResolvedValue({ provider: "twilio", status: "sent", externalId: "1" });
    mocks.reserve.mockReset().mockResolvedValue({ reservationId: "r" });
    mocks.release.mockReset().mockResolvedValue({});
    campaign = {
      id: "c", workspace_id: "w", user_id: "u", name: "Promo", channel: "sms",
      audience_segment: "all", message_template: "Hi {{name}}", status: "draft",
    };
    mocks.tables = {
      contacts: [
        { id: "yes", name: "Ana Diaz", phone: "+1 555 000 0001" },
        { id: "never", name: "Bob", phone: "+15550000002" },
        { id: "left", name: "Cid", phone: "+15550000003" },
      ],
      lead_intake_consents: [consent("yes", "granted"), consent("left", "granted"), consent("left", "revoked")],
    };
  });

  it("messages only people who currently agree to marketing", async () => {
    const { result } = await run();
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0][0]).toMatchObject({ recipient: "+15550000001", body: "Hi Ana" });
    expect(result).toMatchObject({ targeted: 3, sent: 1, failed: 0, noConsent: 2 });
  });

  it("stores real counts and never invents delivered or read numbers", async () => {
    await run();
    const saved = mocks.updates.at(-1)!;
    expect(saved).toMatchObject({ status: "completed", sent_count: 1 });
    expect(saved).not.toHaveProperty("delivered_count");
    expect(saved).not.toHaveProperty("read_count");
  });

  it("does not report a failed send as sent, and gives the quota back", async () => {
    mocks.send.mockResolvedValue({ provider: "twilio", status: "failed", error: "bad number" });
    const { result } = await run();
    expect(result).toMatchObject({ sent: 0, failed: 1, firstError: "bad number" });
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.updates.at(-1)).toMatchObject({ status: "paused", sent_count: 0 });
  });

  it("never sends from the platform's account", async () => {
    mocks.shared = true;
    await expect(run()).rejects.toThrow("Connect your own Twilio account");
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.updates.at(-1)).toMatchObject({ status: "paused" });
  });

  it("skips WhatsApp contacts outside the 24-hour window or who said stop", async () => {
    campaign!.channel = "whatsapp";
    mocks.tables.lead_intake_consents = ["yes", "never", "left"].map((id) => consent(id, "granted"));
    mocks.tables.inbox_messages = [
      { content: "hello", thread: { contact_id: "yes" } },
      { content: "STOP", thread: { contact_id: "left" } },
    ];
    const { result } = await run();
    expect(result).toMatchObject({ sent: 1, outsideWindow: 2 });
  });

  it("refuses a campaign that was already claimed", async () => {
    campaign = null;
    await expect(run()).rejects.toThrow("already sent");
  });
});
