import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import { isRotatingMasterKey, masterKeys } from "@/lib/security/master-key.mjs";
import { resealRow } from "@/lib/whatsapp/web-session-store.mjs";

const BATCH = 100;

/** Older rows kept the database's provider name; the secret itself was sealed with the app's name. */
const PROVIDER_ALIASES: Record<string, string> = {
  email: "gmail",
  google_calendar: "google-calendar",
  whatsapp: "whatsapp-business",
};

type CredentialRow = {
  provider: string;
  encrypted_payload: string;
  initialization_vector: string;
  authentication_tag: string;
  key_version: number;
};

const aad = (provider: string, version: number) =>
  Buffer.from(`j10-nexus:integration:${provider}:v${version}`, "utf8");

function reencrypt(row: CredentialRow) {
  const keys = masterKeys();
  const names = [...new Set([PROVIDER_ALIASES[row.provider], row.provider, row.provider.replaceAll("_", "-")])].filter(Boolean);

  for (const { value } of keys) {
    for (const provider of names) {
      let plain: Buffer;
      try {
        const decipher = createDecipheriv(
          "aes-256-gcm",
          Buffer.from(value, "base64"),
          Buffer.from(row.initialization_vector, "base64"),
          { authTagLength: 16 },
        );
        decipher.setAAD(aad(provider, row.key_version));
        decipher.setAuthTag(Buffer.from(row.authentication_tag, "base64"));
        plain = Buffer.concat([decipher.update(Buffer.from(row.encrypted_payload, "base64")), decipher.final()]);
      } catch {
        continue;
      }

      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", Buffer.from(keys[0].value, "base64"), iv, { authTagLength: 16 });
      cipher.setAAD(aad(provider, keys[0].version));
      const sealed = Buffer.concat([cipher.update(plain), cipher.final()]);
      return {
        encrypted_payload: sealed.toString("base64"),
        initialization_vector: iv.toString("base64"),
        authentication_tag: cipher.getAuthTag().toString("base64"),
        key_version: keys[0].version,
      };
    }
  }
  return null;
}

/** Re-encrypts stored secrets with the newest key. Does nothing unless a key is being replaced. */
export async function rotateStoredSecrets(supabase: SupabaseClient) {
  const result = { active: isRotatingMasterKey(), moved: 0, unreadable: 0 };
  if (!result.active) return result;

  for (let from = 0; ; from += BATCH) {
    const { data: connections, error } = await supabase
      .from("integrations")
      .select("id")
      .not("credential_reference", "is", null)
      .order("id")
      .range(from, from + BATCH - 1);
    if (error) throw new Error(`Could not list connections (${error.code ?? "unknown"}).`);

    for (const { id } of connections ?? []) {
      const { data, error: readError } = await supabase.rpc("get_integration_credential_envelope", { p_integration_id: id });
      if (readError) throw new Error(`Could not read a stored credential (${readError.code ?? "unknown"}).`);
      const row = (Array.isArray(data) ? data[0] : data) as CredentialRow | null;
      if (!row || row.key_version === masterKeys()[0].version) continue;

      const next = reencrypt(row);
      if (!next) {
        result.unreadable += 1;
        continue;
      }
      const { error: writeError } = await supabase.rpc("store_integration_credential_envelope", {
        p_integration_id: id,
        p_encrypted_payload: next.encrypted_payload,
        p_initialization_vector: next.initialization_vector,
        p_authentication_tag: next.authentication_tag,
        p_algorithm: "aes-256-gcm",
        p_key_version: next.key_version,
      });
      if (writeError) throw new Error(`Could not update a stored credential (${writeError.code ?? "unknown"}).`);
      result.moved += 1;
    }
    if ((connections?.length ?? 0) < BATCH) break;
  }

  for (let from = 0; ; from += BATCH) {
    const { data: rows, error: sessionError } = await supabase
      .from("whatsapp_web_session_state")
      .select("workspace_id, key, value")
      .order("workspace_id")
      .order("key")
      .range(from, from + BATCH - 1);
    if (sessionError) throw new Error(`Could not read WhatsApp sessions (${sessionError.code ?? "unknown"}).`);

    for (const row of rows ?? []) {
      let value: string | null;
      try {
        value = resealRow(row.workspace_id, row.key, row.value);
      } catch {
        result.unreadable += 1;
        continue;
      }
      if (!value) continue;
      await supabase
        .from("whatsapp_web_session_state")
        .update({ value })
        .eq("workspace_id", row.workspace_id)
        .eq("key", row.key)
        .eq("value", row.value);
      result.moved += 1;
    }
    if ((rows?.length ?? 0) < BATCH) break;
  }

  return result;
}
