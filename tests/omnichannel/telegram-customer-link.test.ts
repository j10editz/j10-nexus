import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTelegramCustomerLink, parseTelegramCustomerLink } from "@/lib/telegram/customer-link";
import { geminiText } from "@/lib/ai/gemini-text";
import { formatTelegramHtml, getWorkspaceBotConfig } from "@/lib/ai/telegram-assistant";

const mocks = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown> | null>, rpc: vi.fn() }));

function query() {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "eq", "or", "order", "limit", "filter"]) chain[name] = () => chain;
  chain.maybeSingle = async () => ({ data: mocks.rows.shift() ?? null, error: null });
  return chain;
}
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));
vi.mock("@/lib/integrations/webhooks/service-client", () => ({ createWebhookServiceClient: () => ({ from: query, rpc: mocks.rpc }) }));
vi.mock("@/lib/omnichannel/provider-contract", () => ({ persistCanonicalTelegramInbound: vi.fn() }));

import { POST } from "@/app/api/webhooks/telegram/route";

const id = "3f331b3e-1e92-45b9-9493-c804c5fb756c";
let update = 9_000;
const start = (param: string) =>
  POST(new Request("https://example.test/api/webhooks/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "secret" },
    body: JSON.stringify({ update_id: ++update, message: { message_id: 1, chat: { id: 7, type: "private" }, from: { id: 7 }, text: `/start ${param}` } }),
  }));

describe("Telegram customer link", () => {
  const telegram = vi.fn(async (...args: [string, RequestInit?]) => args && Response.json({ ok: true }));
  beforeEach(() => {
    mocks.rows = [];
    mocks.rpc.mockReset().mockResolvedValue({ data: { thread_id: "t" }, error: null });
    telegram.mockClear();
    vi.stubGlobal("fetch", telegram);
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "secret");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "token");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("round-trips the connection and rejects anything else", () => {
    const param = new URL(getTelegramCustomerLink(id)).searchParams.get("start")!;
    expect(param.length).toBeLessThanOrEqual(64);
    expect(parseTelegramCustomerLink(param)).toBe(id);
    expect(parseTelegramCustomerLink("w_123")).toBeNull();
    expect(parseTelegramCustomerLink(`${param}x`)).toBeNull();
  });

  it("routes the customer to the business named in the link", async () => {
    mocks.rows = [{ workspace_id: "workspace-b", public_configuration: { is_official: true } }, { id }];
    await start(`w_${id.replace(/-/g, "")}`);
    expect(mocks.rpc).toHaveBeenCalledWith("ingest_telegram_update_transactional", expect.objectContaining({ p_workspace_id: "workspace-b" }));
  });

  it.each([null, { workspace_id: "workspace-b", public_configuration: { is_official: false } }])(
    "stores nothing when the connection is missing or uses its own bot",
    async (row) => {
      mocks.rows = [row];
      await start(`w_${id.replace(/-/g, "")}`);
      expect(mocks.rpc).not.toHaveBeenCalled();
      expect(String(telegram.mock.calls[0][1]?.body)).toContain("no longer active");
    },
  );

  it("does not invent hours, prices or services for a new business", async () => {
    mocks.rows = [{ name: "Acme" }, null];
    const { config } = await getWorkspaceBotConfig({ from: query } as never, "workspace-a");
    expect(config).toMatchObject({ business_name: "Acme", business_hours: "", pricing_details: "", services: [] });
  });

  it("shows built-in bold text as bold and keeps other markup escaped", () => {
    expect(formatTelegramHtml("<b>Acme</b> <a href='x'>hi</a> & co")).toEqual({
      html: "<b>Acme</b> &lt;a href='x'&gt;hi&lt;/a&gt; &amp; co",
      plain: "Acme <a href='x'>hi</a> & co",
    });
  });

  it("keeps the whole answer when Gemini splits it", () => {
    const parts = [{ text: "secret plan", thought: true }, { text: "Hello" }, { text: " Cust!" }];
    expect(geminiText({ candidates: [{ content: { parts } }] })).toBe("Hello Cust!");
    expect(geminiText({})).toBe("");
  });
});
