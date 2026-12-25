import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/auth";
import { createOwnerAlertCode } from "@/lib/notifications/owner-telegram";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";

const OFFICIAL_BOT = "j10_nexus_leads_bot";
const failed = (what: string, error: unknown) => {
  console.error(`${what} /api/owner-alerts/telegram error:`, error instanceof Error ? error.message : error);
  return NextResponse.json({ success: false, error: "That did not work. Try again." }, { status: 500 });
};

/** Each person only ever sees and changes their own Telegram. */
export async function GET() {
  const auth = await requireApiWorkspaceContext("admin");
  if (auth.error) return auth.error;
  const { data, error } = await createAdminSupabaseClient()
    .from("owner_telegram_links").select("chat_id").eq("workspace_id", auth.context.workspace.id).eq("user_id", auth.context.user.id).maybeSingle();
  if (error) return failed("GET", error.message);
  return NextResponse.json({ success: true, on: Boolean(data?.chat_id) });
}

export async function POST() {
  const auth = await requireApiWorkspaceContext("admin");
  if (auth.error) return auth.error;
  try {
    const code = await createOwnerAlertCode(createAdminSupabaseClient(), auth.context.workspace.id, auth.context.user.id);
    return NextResponse.json({ success: true, link: `https://t.me/${OFFICIAL_BOT}?start=${code}` });
  } catch (error) {
    return failed("POST", error);
  }
}

export async function DELETE() {
  const auth = await requireApiWorkspaceContext("admin");
  if (auth.error) return auth.error;
  const { error } = await createAdminSupabaseClient()
    .from("owner_telegram_links").delete().eq("workspace_id", auth.context.workspace.id).eq("user_id", auth.context.user.id);
  if (error) return failed("DELETE", error.message);
  return NextResponse.json({ success: true, on: false });
}
