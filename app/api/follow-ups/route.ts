import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/auth";
import { followUpSettings } from "@/lib/follow-ups/settings";
import { normalizeReviewLink } from "@/lib/marketing/review-request";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";

async function read(supabase: ReturnType<typeof createServerSupabaseClient>, workspaceId: string) {
  const { data, error } = await supabase.from("bot_configurations").select("follow_ups").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function GET() {
  const auth = await requireApiWorkspaceContext("viewer");
  if (auth.error) return auth.error;
  const workspaceId = auth.context.workspace.id;
  try {
    const supabase = createServerSupabaseClient();
    const [saved, { count }] = await Promise.all([
      read(supabase, workspaceId),
      supabase.from("inbox_messages").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("metadata->>followUp", "review").neq("delivery_status", "failed"),
    ]);
    return NextResponse.json({ success: true, settings: followUpSettings(saved?.follow_ups), reviewsAsked: count ?? 0 });
  } catch (error) {
    console.error("GET /api/follow-ups error:", error);
    return NextResponse.json({ success: false, error: "These settings did not load." }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const auth = await requireApiWorkspaceContext("manager");
  if (auth.error) return auth.error;
  const { workspace } = auth.context;
  const body = await req.json().catch(() => ({}));
  if (typeof body.reviewLink === "string" && body.reviewLink.trim() && !normalizeReviewLink(body.reviewLink)) {
    return NextResponse.json({ success: false, error: "That is not a Google review link." }, { status: 400 });
  }
  try {
    const supabase = createServerSupabaseClient();
    const saved = await read(supabase, workspace.id);
    const change = Object.fromEntries(["reviews", "reviewLink", "digest"].filter((key) => body[key] !== undefined).map((key) => [key, body[key]]));
    const settings = followUpSettings({ ...followUpSettings(saved?.follow_ups), ...change });
    const { error } = saved
      ? await supabase.from("bot_configurations").update({ follow_ups: settings }).eq("workspace_id", workspace.id)
      // The database's own defaults name opening hours. The bot must not tell customers hours nobody entered.
      : await supabase.from("bot_configurations").insert({
          workspace_id: workspace.id, business_name: workspace.brand_name || workspace.name, business_hours: "", escalation_instructions: "",
          supported_languages: ["English", "Spanish", "French"], follow_ups: settings,
        });
    if (error) throw error;
    return NextResponse.json({ success: true, settings });
  } catch (error) {
    console.error("PATCH /api/follow-ups error:", error);
    return NextResponse.json({ success: false, error: "That did not save. Try again." }, { status: 500 });
  }
}
