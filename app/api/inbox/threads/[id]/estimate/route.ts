import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/auth";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";

/** The owner says an estimate went out, or stops the check-ins. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireApiWorkspaceContext("agent");
  if (auth.error) return auth.error;
  const workspaceId = auth.context.workspace.id;
  const { id: threadId } = await params;
  const { action } = await req.json().catch(() => ({}));
  if (action !== "sent" && action !== "stop") return NextResponse.json({ success: false, error: "Unknown action." }, { status: 400 });
  try {
    const supabase = createAdminSupabaseClient();
    const { data: thread, error } = await supabase
      .from("inbox_threads").select("id, contact_id, metadata").eq("id", threadId).eq("workspace_id", workspaceId).maybeSingle();
    if (error || !thread) return NextResponse.json({ success: false, error: "Conversation not found." }, { status: 404 });

    if (action === "stop") {
      const { error: notStopped } = await supabase.from("estimate_follow_ups").update({ status: "closed" }).eq("thread_id", threadId).eq("workspace_id", workspaceId);
      if (notStopped) throw notStopped;
      return NextResponse.json({ success: true, estimate: null });
    }

    // The stage first: a customer still marked as won would close the new estimate at once.
    const { error: stageNotSaved } = thread.contact_id
      ? await supabase.from("contacts").update({ deal_stage: "proposal", updated_at: new Date().toISOString() }).eq("id", thread.contact_id).eq("workspace_id", workspaceId)
      : await supabase.from("inbox_threads").update({ metadata: { ...(thread.metadata ?? {}), dealStage: "proposal" } }).eq("id", threadId).eq("workspace_id", workspaceId);
    if (stageNotSaved) throw stageNotSaved;
    const { data: estimate, error: notSaved } = await supabase
      .from("estimate_follow_ups")
      .upsert({ thread_id: threadId, workspace_id: workspaceId, sent_at: new Date().toISOString(), follow_ups: 0, last_follow_up_at: null, status: "open" }, { onConflict: "thread_id" })
      .select("sent_at, status").single();
    if (notSaved) throw notSaved;
    return NextResponse.json({ success: true, estimate: { sentAt: estimate.sent_at, status: estimate.status } });
  } catch (error) {
    console.error("POST /api/inbox/threads/[id]/estimate error:", error);
    return NextResponse.json({ success: false, error: "That did not save. Try again." }, { status: 500 });
  }
}
