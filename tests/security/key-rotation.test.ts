import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { activeMasterKey, isRotatingMasterKey, masterKeys } from "@/lib/security/master-key.mjs";
import { rotateStoredSecrets } from "@/lib/security/rotate-secrets";
import { getIntegrationCredentials, storeIntegrationCredentials } from "@/lib/integrations/credentials";
import { readBridgeState, writeBridgeState } from "@/lib/whatsapp/web-session-store.mjs";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/integrations/database", () => ({
  getIntegrationConnectionById: async (_client: unknown, _workspace: string, id: string) => ({
    id,
    providerId: "telegram",
    credentialReference: "ref",
  }),
}));

type Session = { workspace_id: string; key: string; value: string };
let envelope: Record<string, unknown> | null = null;
let sessions: Session[] = [];

function table(name: string) {
  const filters: Array<[string, unknown]> = [];
  let patch: Record<string, unknown> | null = null;
  const matches = (row: Record<string, unknown>) =>
    filters.every(([column, value]) => (Array.isArray(value) ? value.includes(row[column]) : row[column] === value));
  const query: Record<string, unknown> = {
    select: () => query,
    not: () => query,
    order: () => query,
    range: () => query,
    update: (next: Record<string, unknown>) => ((patch = next), query),
    eq: (column: string, value: unknown) => (filters.push([column, value]), query),
    in: (column: string, value: unknown[]) => (filters.push([column, value]), query),
    upsert: async (rows: Session[]) => ((sessions = rows), { data: null, error: null }),
    then: (done: (result: unknown) => void) => {
      if (name === "integrations") return done({ data: [{ id: "one" }], error: null });
      const rows = sessions.filter(matches);
      if (patch) rows.forEach((row) => Object.assign(row, patch));
      done({ data: rows, error: null });
    },
  };
  return query;
}

const supabase = {
  from: table,
  rpc: async (name: string, args: Record<string, unknown>) => {
    if (name === "store_integration_credential_envelope") {
      envelope = {
        provider: "telegram",
        encrypted_payload: args.p_encrypted_payload,
        initialization_vector: args.p_initialization_vector,
        authentication_tag: args.p_authentication_tag,
        algorithm: args.p_algorithm,
        key_version: args.p_key_version,
        rotated_at: null,
        last_used_at: null,
      };
      return { data: "ref", error: null };
    }
    return { data: name === "get_integration_credential_envelope" ? [envelope] : null, error: null };
  },
} as never;

const oldKey = randomBytes(32).toString("base64");
const newKey = randomBytes(32).toString("base64");
const read = async () => (await getIntegrationCredentials(supabase, "ws", "one"))?.values.bot_token;

describe("replacing the encryption key", () => {
  beforeEach(async () => {
    vi.stubEnv("J10_MASTER_KEY", "");
    vi.stubEnv("J10_INTEGRATION_ENCRYPTION_KEY", oldKey);
    await storeIntegrationCredentials(supabase, "ws", { connectionId: "one", values: { bot_token: "123:abc", webhook_secret: "hook-secret-value" } });
    await writeBridgeState(supabase, "ws", { connected: true });
  });

  it("does nothing while there is only one key", async () => {
    expect(isRotatingMasterKey()).toBe(false);
    const before = JSON.stringify(envelope);
    expect(await rotateStoredSecrets(supabase)).toEqual({ active: false, moved: 0, unreadable: 0 });
    expect(JSON.stringify(envelope)).toBe(before);
  });

  it("signs and encrypts with the new key at once, and still reads old secrets", async () => {
    vi.stubEnv("J10_MASTER_KEY", newKey);
    expect(activeMasterKey()).toBe(newKey);
    expect(await read()).toBe("123:abc");
    expect(await readBridgeState(supabase, "ws")).toMatchObject({ connected: true });
  });

  it("moves every secret, so the leaked key can be deleted and is then useless", async () => {
    vi.stubEnv("J10_MASTER_KEY", newKey);
    expect(await rotateStoredSecrets(supabase)).toEqual({ active: true, moved: 2, unreadable: 0 });
    expect(envelope?.key_version).toBe(2);
    expect((await rotateStoredSecrets(supabase)).moved).toBe(0);

    vi.stubEnv("J10_INTEGRATION_ENCRYPTION_KEY", "");
    expect(masterKeys()).toHaveLength(1);
    expect(await read()).toBe("123:abc");
    expect(await readBridgeState(supabase, "ws")).toMatchObject({ connected: true });

    vi.stubEnv("J10_MASTER_KEY", "");
    vi.stubEnv("J10_INTEGRATION_ENCRYPTION_KEY", oldKey);
    await expect(read()).rejects.toThrow("could not be decrypted");
  });

  it("reports a secret that neither key opens and leaves it untouched", async () => {
    vi.stubEnv("J10_INTEGRATION_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    vi.stubEnv("J10_MASTER_KEY", newKey);
    const before = JSON.stringify(envelope);
    expect(await rotateStoredSecrets(supabase)).toEqual({ active: true, moved: 0, unreadable: 2 });
    expect(JSON.stringify(envelope)).toBe(before);
  });
});
