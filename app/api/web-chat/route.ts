import { NextResponse } from "next/server";
import { saveBotSettings } from "@/lib/ai/bot-settings";
import { createServerSupabaseClient } from "@/lib/auth";
import { chatPath } from "@/lib/web-chat/link";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";

export async function GET() {
  const auth = await requireApiWorkspaceContext("viewer");
  if (auth.error) return auth.error;
  const { workspace } = auth.context;
  const { data, error } = await createServerSupabaseClient()
    .from("bot_configurations").select("web_chat_id, web_chat_on, business_name").eq("workspace_id", workspace.id).maybeSingle();
  // The page also lists other connections, so a problem here only leaves this one switched off.
  if (error) console.error("GET /api/web-chat error:", error.message);
  if (!data?.web_chat_on) return NextResponse.json({ success: true, on: false, id: null });
  return NextResponse.json({ success: true, on: true, id: data.web_chat_id, path: chatPath(data.web_chat_id, data.business_name || workspace.brand_name || workspace.name) });
}

export async function PATCH(request: Request) {
  const auth = await requireApiWorkspaceContext("admin");
  if (auth.error) return auth.error;
  const { on } = await request.json().catch(() => ({}));
  if (typeof on !== "boolean") return NextResponse.json({ success: false, error: "Choose on or off." }, { status: 400 });
  try {
    const saved = await saveBotSettings(createServerSupabaseClient(), auth.context.workspace, { web_chat_on: on });
    return NextResponse.json({ success: true, on, id: on ? saved.web_chat_id : null });
  } catch (error) {
    console.error("PATCH /api/web-chat error:", error);
    return NextResponse.json({ success: false, error: "That did not save. Try again." }, { status: 500 });
  }
}
