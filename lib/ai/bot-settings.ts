import type { SupabaseClient } from "@supabase/supabase-js";

/** Changes single bot settings. Makes the row when the business has none yet. */
export async function saveBotSettings(
  supabase: SupabaseClient,
  workspace: { id: string; name: string; brand_name?: string | null },
  values: Record<string, unknown>,
) {
  const { data: saved, error } = await supabase
    .from("bot_configurations").update(values).eq("workspace_id", workspace.id).select("*").maybeSingle();
  if (error) throw error;
  if (saved) return saved;
  const { data, error: notSaved } = await supabase
    .from("bot_configurations")
    // The database's own defaults name opening hours. The bot must not tell customers hours nobody entered.
    .insert({
      workspace_id: workspace.id, business_name: workspace.brand_name || workspace.name, business_hours: "", escalation_instructions: "",
      supported_languages: ["English", "Spanish", "French"], ...values,
    })
    .select("*").single();
  if (notSaved) throw notSaved;
  return data;
}
