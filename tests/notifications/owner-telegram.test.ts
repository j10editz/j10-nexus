import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createOwnerAlertCode, isOwnerAlertCode, telegramOwners } from "@/lib/notifications/owner-telegram";

/** Every query resolves to `rows`; what was written or filtered is recorded. */
function database(rows: unknown) {
  const calls: Array<[string, ...unknown[]]> = [];
  const query: Record<string, unknown> = new Proxy({}, {
    get: (_, name: string) => name === "then"
      ? (done: (value: unknown) => void) => done({ data: rows, error: null })
      : (...args: unknown[]) => { calls.push([name, ...args]); return query; },
  });
  return { client: { from: () => query } as never, calls };
}

const alert = { workspaceId: "w", title: "New booking", message: "Haircut, Sat.", link: "https://j10.example/dashboard/booking", quiet: true };
const row = { user_id: "u", chat_id: "77", workspaces: { name: "Glow" } };
const send = vi.fn();

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "1:test");
  vi.stubGlobal("fetch", send.mockReset().mockResolvedValue({ ok: true, status: 200 }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("alerts on the owner's Telegram", () => {
  it("makes a code Telegram accepts, and stores only its fingerprint", async () => {
    const { client, calls } = database(null);
    const code = await createOwnerAlertCode(client, "w", "u");
    expect(isOwnerAlertCode(code)).toBe(true);
    expect(code).toMatch(/^[\w-]{1,64}$/);
    expect(JSON.stringify(calls)).not.toContain(code);
    for (const other of ["o_short", `w_${"a".repeat(32)}`, `b_${"a".repeat(32)}`]) expect(isOwnerAlertCode(other)).toBe(false);
  });

  it("names the business and sends only to the people asked for", async () => {
    const { client, calls } = database([row]);
    await telegramOwners(client, ["u"], alert);
    expect(calls).toContainEqual(["eq", "workspace_id", "w"]);
    expect(calls).toContainEqual(["in", "user_id", ["u"]]);
    expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({ chat_id: "77", text: "Glow: New booking\n\nHaircut, Sat.", disable_notification: true });
  });

  it("disconnects somebody who blocked the bot, and nobody for another error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    send.mockResolvedValue({ ok: false, status: 500 });
    const busy = database([row]);
    await telegramOwners(busy.client, ["u"], alert);
    expect(busy.calls.some(([name]) => name === "update")).toBe(false);
    send.mockResolvedValue({ ok: false, status: 403 });
    const blocked = database([row]);
    await telegramOwners(blocked.client, ["u"], alert);
    expect(blocked.calls).toContainEqual(["update", { chat_id: null, linked_at: null }]);
  });

  it("never breaks the alert when Telegram is down", async () => {
    send.mockRejectedValue(new Error("down"));
    await expect(telegramOwners(database([row]).client, ["u"], alert)).resolves.toBeUndefined();
  });

  it("keeps the links away from the browser", () => {
    const sql = readFileSync("supabase/migrations/20270103_owner_telegram_alerts.sql", "utf8");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on public.owner_telegram_links from public, anon, authenticated");
  });
});
