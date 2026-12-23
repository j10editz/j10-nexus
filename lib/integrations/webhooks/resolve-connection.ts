import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Finds the one connected integration that owns an external account.
 * Unknown or ambiguous accounts return null: never fall back to another workspace.
 */
export async function resolveWebhookConnection(
  supabase: SupabaseClient,
  provider: string,
  externalAccountId: string,
): Promise<{ id: string; workspace_id: string } | null> {
  if (!externalAccountId) return null;

  const { data, error } = await supabase
    .from("integrations")
    .select("id, workspace_id")
    .eq("provider", provider)
    .eq("status", "connected")
    .eq("external_account_id", externalAccountId)
    .limit(2);

  if (error) throw error;
  return data?.length === 1 ? data[0] : null;
}
