import { randomBytes } from "node:crypto";
import * as baileys from "@whiskeysockets/baileys";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearSession, readBridgeState, loadSupabaseAuthState, writeBridgeState } from "@/lib/whatsapp/web-session-store.mjs";

type Row = { workspace_id: string; key: string; value: string };
let rows: Row[] = [];

function fakeSupabase() {
  return {
    from: () => {
      const filters: Array<(row: Row) => boolean> = [];
      let remove = false;
      const query = {
        select: () => query,
        delete: () => ((remove = true), query),
        eq: (column: keyof Row, value: string) => (filters.push((row) => row[column] === value), query),
        in: (column: keyof Row, values: string[]) => (filters.push((row) => values.includes(row[column])), query),
        upsert: async (next: Row[]) => {
          rows = rows.filter((row) => !next.some((n) => n.workspace_id === row.workspace_id && n.key === row.key)).concat(next);
          return { data: null, error: null };
        },
        then: (resolve: (result: { data: Row[]; error: null }) => void) => {
          const data = rows.filter((row) => filters.every((filter) => filter(row)));
          if (remove) rows = rows.filter((row) => !data.includes(row));
          resolve({ data, error: null });
        },
      };
      return query;
    },
  };
}

describe("WhatsApp Web pilot session store", () => {
  beforeEach(() => {
    rows = [];
    vi.stubEnv("J10_INTEGRATION_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  });

  it("restores the same session after a restart and stores nothing readable", async () => {
    const supabase = fakeSupabase();
    const first = await loadSupabaseAuthState(supabase, "ws_a", baileys);
    await first.saveCreds();
    await first.state.keys.set({ session: { one: Buffer.from("secret-session"), two: null } });

    const second = await loadSupabaseAuthState(supabase, "ws_a", baileys);
    expect(second.state.creds.noiseKey).toEqual(first.state.creds.noiseKey);
    const restored = (await second.state.keys.get("session", ["one", "two"])) as Record<string, Buffer>;
    expect(Buffer.from(restored.one).toString()).toBe("secret-session");
    expect(JSON.stringify(rows)).not.toMatch(/noiseKey|secret-session/);
  });

  it("keeps workspaces apart, even if a row is copied across", async () => {
    const supabase = fakeSupabase();
    await writeBridgeState(supabase, "ws_a", { connected: true });
    expect(await readBridgeState(supabase, "ws_b")).toBeNull();

    rows.push({ ...rows[0], workspace_id: "ws_b" });
    await expect(readBridgeState(supabase, "ws_b")).rejects.toThrow();

    await clearSession(supabase, "ws_a");
    expect(await readBridgeState(supabase, "ws_a")).toBeNull();
  });
});
