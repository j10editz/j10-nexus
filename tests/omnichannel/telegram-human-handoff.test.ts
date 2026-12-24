import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateAndSendTelegramAIResponse } from "@/lib/ai/telegram-assistant";

vi.mock("@/lib/telegram/bot-token", () => ({ resolveTelegramBotToken: vi.fn(async () => "token") }));

const PAID = {
  id: "sub-1",
  workspace_id: "workspace-a",
  plan_id: "growth",
  status: "active",
  provenance: "stripe",
  monthly_message_limit: 1000,
  messages_used_this_period: 0,
  current_period_end: new Date(Date.now() + 86_400_000).toISOString(),
};

/** One in-memory row per table; enough for reads and metadata updates. */
function database(tables: Record<string, Record<string, unknown> | null>) {
  return {
    from: (table: string) => {
      let change: Record<string, unknown> | null = null;
      const run = () => {
        if (change) tables[table] = { ...tables[table], ...change };
        return { data: tables[table] ?? null, error: null };
      };
      const chain = {
        select: () => chain,
        eq: () => chain,
        insert: async () => ({ error: null }),
        update: (value: Record<string, unknown>) => ((change = value), chain),
        maybeSingle: async () => run(),
        then: (resolve: (value: unknown) => void) => resolve(run()),
      };
      return chain;
    },
  };
}

describe("asking for a person on Telegram", () => {
  const telegram = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ok: true, result: { message_id: 9 } }));
  beforeEach(() => vi.stubGlobal("fetch", telegram));
  afterEach(() => {
    vi.unstubAllGlobals();
    telegram.mockClear();
  });

  const ask = (tables: Record<string, Record<string, unknown> | null>, messageText: string) =>
    generateAndSendTelegramAIResponse({
      supabase: database(tables) as never,
      workspaceId: "workspace-a",
      threadId: "thread-a",
      chatId: "42",
      messageText,
      senderName: "Ana",
    });

  it("tells the customer, then pauses the AI", async () => {
    const tables = { workspaces: { name: "Acme" }, inbox_threads: { id: "thread-a", metadata: { receiving_bot_id: "official" } } };
    const result = await ask(tables, "I want to talk to a person");
    expect(result.deliveryStatus).toBe("sent");
    expect(String(telegram.mock.calls[0][1]?.body)).toContain("Send START to use the automated assistant again");
    expect(tables.inbox_threads.metadata).toMatchObject({ humanHandoff: true, aiBotEnabled: false, receiving_bot_id: "official" });

    telegram.mockClear();
    await ask(tables, "/privacy");
    expect(telegram).not.toHaveBeenCalled();
  });

  it("keeps the bot link on a fixed reply", async () => {
    const tables = { workspaces: { name: "Acme" }, inbox_threads: { id: "thread-a", metadata: { receiving_bot_id: "bot-1" } }, workspace_subscriptions: PAID };
    await ask(tables, "/start");
    expect(tables.inbox_threads.metadata).toMatchObject({ receiving_bot_id: "bot-1" });
  });
});
