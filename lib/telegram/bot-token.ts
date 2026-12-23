import type { SupabaseClient } from "@supabase/supabase-js";
import { getIntegrationCredentials } from "@/lib/integrations/credentials";

/**
 * A workspace with its own bot must reply from that bot, never from the shared one.
 * Shared-bot workspaces use the server token, so rotating it takes effect everywhere.
 */
export async function resolveTelegramBotToken(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<string | null> {
  const { data: integration, error } = await supabase
    .from("integrations")
    .select("id, public_configuration")
    .eq("workspace_id", workspaceId)
    .eq("provider", "telegram")
    .maybeSingle();
  if (error) return null;

  const sharedToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
  const isOfficial = integration?.public_configuration?.is_official;
  if (!integration || isOfficial === true) return sharedToken;

  try {
    const stored = await getIntegrationCredentials(supabase, workspaceId, integration.id);
    const ownToken = stored?.values?.bot_token || stored?.values?.telegramBotToken;
    if (ownToken) return ownToken;
  } catch {
    // Fall through: a custom bot must not borrow the shared token.
  }
  return isOfficial === false ? null : sharedToken;
}
