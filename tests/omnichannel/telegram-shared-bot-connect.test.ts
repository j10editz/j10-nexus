import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  rpc: vi.fn(),
  after: vi.fn(),
  credentials: vi.fn(),
  context: vi.fn(),
}));

function query() {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "eq", "or", "order", "limit", "filter"]) chain[name] = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(async () => ({ data: mocks.rows.shift() ?? null, error: null }));
  return chain;
}

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: mocks.after }));
vi.mock("@/lib/integrations/webhooks/service-client", () => ({
  createWebhookServiceClient: () => ({ from: query, rpc: mocks.rpc }),
}));
vi.mock("@/lib/omnichannel/provider-contract", () => ({ persistCanonicalTelegramInbound: vi.fn() }));
vi.mock("@/lib/integrations/credentials", () => ({ getIntegrationCredentials: mocks.credentials }));
vi.mock("@/lib/workspaces/server", () => ({ getActiveWorkspaceContext: mocks.context }));

import { POST as webhook } from "@/app/api/webhooks/telegram/route";
import { POST as startBusinessSession } from "@/app/api/integrations/telegram/session/route";
import { resolveTelegramBotToken } from "@/lib/telegram/bot-token";
import { isAuthorizedWorker } from "@/lib/workers/auth";

let updateId = 5_000;
const send = (text: string, type = "private") =>
  webhook(new Request("https://example.test/api/webhooks/telegram", {
    method: "POST",
    headers: { "x-telegram-bot-api-secret-token": "webhook-secret" },
    body: JSON.stringify({
      update_id: ++updateId,
      message: { message_id: 1, chat: { id: 42, type }, from: { id: 42, first_name: "Ana" }, text },
    }),
  }));

describe("shared Telegram bot", () => {
  const telegram = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ok: true, result: {} }));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rows = [];
    mocks.rpc.mockResolvedValue({ data: { success: true }, error: null });
    vi.stubGlobal("fetch", telegram);
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "webhook-secret");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "shared-token");
    vi.stubEnv("TELEGRAM_WORKER_SECRET", "");
    vi.stubEnv("ENABLE_TELEGRAM_BUSINESS_SECRETARY", "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("tells an unlinked private chat what to do, without storing anything", async () => {
    expect((await send("Hi, what are your hours?")).status).toBe(200);
    expect(String(telegram.mock.calls[0][1]?.body)).toContain("isn't linked to a business");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("stays quiet in unlinked groups", async () => {
    await send("hello", "group");
    expect(telegram).not.toHaveBeenCalled();
  });

  it("stores a linked chat under the ID used to find it again, and replies without a worker secret", async () => {
    mocks.rows = [{ workspace_id: "workspace-a" }, { id: "integration-a" }];
    await send("Hi");
    expect(mocks.rpc).toHaveBeenCalledWith("ingest_telegram_update_transactional", expect.objectContaining({
      p_workspace_id: "workspace-a",
      p_receiving_bot_id: "official",
      p_integration_id: "integration-a",
    }));
    expect(mocks.after).toHaveBeenCalledOnce();
  });

  it("stops answering older chats once the business disconnects Telegram", async () => {
    mocks.rows = [{ workspace_id: "workspace-a" }, { id: "integration-a", status: "disconnected" }];
    expect((await send("Hi")).status).toBe(200);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(String(telegram.mock.calls[0][1]?.body)).toContain("no longer on Telegram");
  });

  it("gives two messages with the same Telegram number different inbox IDs", async () => {
    mocks.rows = [{ workspace_id: "workspace-a" }, { id: "integration-a" }, { workspace_id: "workspace-a" }, { id: "integration-a" }];
    await send("Hi");
    await send("/start");
    const ids = mocks.rpc.mock.calls.map((call) => call[1].p_external_message_id);
    expect(new Set(ids).size).toBe(2);
  });

  it("asks Telegram to retry a real failure, but not a message it already has", async () => {
    mocks.rows = [{ workspace_id: "workspace-a" }, { id: "integration-a" }, { workspace_id: "workspace-a" }, { id: "integration-a" }];
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "57014", message: "timeout" } });
    expect((await send("Hi")).status).toBe(500);
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23505", message: "duplicate key" } });
    expect((await send("Hi")).status).toBe(200);
  });

  it("does not hand out Telegram Business links while that mode is off", async () => {
    mocks.context.mockResolvedValue({ workspace: { id: "workspace-a", status: "active" }, user: { id: "user-a" } });
    const response = await startBusinessSession(new Request("https://example.test", { method: "POST" }));
    expect(response.status).toBe(409);
  });

  it("never sends a custom bot's replies through the shared bot", async () => {
    const db = { from: query } as never;
    const custom = { id: "integration-a", public_configuration: { is_official: false } };

    mocks.rows = [custom];
    mocks.credentials.mockResolvedValue({ values: { bot_token: "own-token" } });
    expect(await resolveTelegramBotToken(db, "workspace-a")).toBe("own-token");

    mocks.rows = [custom];
    mocks.credentials.mockRejectedValue(new Error("vault unavailable"));
    expect(await resolveTelegramBotToken(db, "workspace-a")).toBeNull();

    mocks.rows = [{ id: "integration-a", public_configuration: { is_official: true } }];
    expect(await resolveTelegramBotToken(db, "workspace-a")).toBe("shared-token");
  });

  it("refuses worker calls when no secret is configured", () => {
    const call = (token: string) => new Request("https://example.test", { headers: { authorization: `Bearer ${token}` } });
    expect(isAuthorizedWorker(call("anything"), undefined, "")).toBe(false);
    expect(isAuthorizedWorker(call(""), undefined)).toBe(false);
    expect(isAuthorizedWorker(call("right"), undefined, "right")).toBe(true);
    expect(isAuthorizedWorker(call("wrong"), "right")).toBe(false);
  });
});
