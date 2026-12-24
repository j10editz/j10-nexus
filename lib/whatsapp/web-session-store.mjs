import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { masterKeys } from "../security/master-key.mjs";

const TABLE = "whatsapp_web_session_state";
const BRIDGE_KEY = "bridge-state";
const CHUNK = 100;

function keyBytes(value) {
  const key = Buffer.from(value ?? "", "base64");
  if (key.length !== 32) throw new Error("J10_MASTER_KEY must be 32 bytes, base64 encoded.");
  return key;
}

// The workspace and row name are authenticated, so a row cannot be moved to another workspace.
function seal(workspaceId, key, text) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(masterKeys()[0]?.value), iv);
  cipher.setAAD(Buffer.from(`${workspaceId}:${key}`));
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

function openWithKey(workspaceId, key, value, masterKey) {
  const raw = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", keyBytes(masterKey), raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(`${workspaceId}:${key}`));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

/** Tries each configured key, so a session survives a key replacement. */
function open(workspaceId, key, value) {
  let failure = new Error("No encryption key is configured.");
  for (const { value: masterKey } of masterKeys()) {
    try {
      return openWithKey(workspaceId, key, value, masterKey);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/** Moves one stored row to the newest key. Returns null when it is already there. */
export function resealRow(workspaceId, key, value) {
  try {
    openWithKey(workspaceId, key, value, masterKeys()[0]?.value);
    return null;
  } catch {
    return seal(workspaceId, key, open(workspaceId, key, value));
  }
}

async function check(query) {
  const { data, error } = await query;
  if (error) throw new Error(`WhatsApp session storage failed (${error.code ?? "unknown"}).`);
  return data;
}

async function readRows(supabase, workspaceId, keys) {
  const found = {};
  for (let i = 0; i < keys.length; i += CHUNK) {
    const rows = await check(
      supabase.from(TABLE).select("key, value").eq("workspace_id", workspaceId).in("key", keys.slice(i, i + CHUNK)),
    );
    for (const row of rows) found[row.key] = open(workspaceId, row.key, row.value);
  }
  return found;
}

async function writeRows(supabase, workspaceId, entries) {
  const updated_at = new Date().toISOString();
  for (let i = 0; i < entries.length; i += CHUNK) {
    await check(
      supabase.from(TABLE).upsert(
        entries.slice(i, i + CHUNK).map(([key, text]) => ({
          workspace_id: workspaceId,
          key,
          value: seal(workspaceId, key, text),
          updated_at,
        })),
      ),
    );
  }
}

export async function readBridgeState(supabase, workspaceId) {
  const rows = await readRows(supabase, workspaceId, [BRIDGE_KEY]);
  return rows[BRIDGE_KEY] ? JSON.parse(rows[BRIDGE_KEY]) : null;
}

export async function writeBridgeState(supabase, workspaceId, state) {
  await writeRows(supabase, workspaceId, [[BRIDGE_KEY, JSON.stringify({ ...state, updatedAt: Date.now() })]]);
}

export async function clearSession(supabase, workspaceId) {
  await check(supabase.from(TABLE).delete().eq("workspace_id", workspaceId));
}

/** Baileys auth state backed by Supabase. `baileys` is the imported library. */
export async function loadSupabaseAuthState(supabase, workspaceId, baileys) {
  const { BufferJSON, initAuthCreds, proto } = baileys;
  const saved = (await readRows(supabase, workspaceId, ["creds"])).creds;
  const creds = saved ? JSON.parse(saved, BufferJSON.reviver) : initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        async get(type, ids) {
          const rows = await readRows(supabase, workspaceId, ids.map((id) => `${type}:${id}`));
          const result = {};
          for (const id of ids) {
            const text = rows[`${type}:${id}`];
            if (!text) continue;
            const value = JSON.parse(text, BufferJSON.reviver);
            result[id] = type === "app-state-sync-key" ? proto.Message.AppStateSyncKeyData.fromObject(value) : value;
          }
          return result;
        },
        async set(data) {
          const upserts = [];
          const removals = [];
          for (const [type, values] of Object.entries(data)) {
            for (const [id, value] of Object.entries(values)) {
              if (value) upserts.push([`${type}:${id}`, JSON.stringify(value, BufferJSON.replacer)]);
              else removals.push(`${type}:${id}`);
            }
          }
          await writeRows(supabase, workspaceId, upserts);
          for (let i = 0; i < removals.length; i += CHUNK) {
            await check(
              supabase.from(TABLE).delete().eq("workspace_id", workspaceId).in("key", removals.slice(i, i + CHUNK)),
            );
          }
        },
      },
    },
    saveCreds: () => writeRows(supabase, workspaceId, [["creds", JSON.stringify(creds, BufferJSON.replacer)]]),
  };
}
