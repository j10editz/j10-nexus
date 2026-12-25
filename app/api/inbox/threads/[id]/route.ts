import { NextResponse } from "next/server";
import { getActiveWorkspaceContext } from "@/lib/workspaces/server";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/auth";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const context = await getActiveWorkspaceContext();
    if (!context || !context.user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized." },
        { status: 401 }
      );
    }

    const wsId = context.workspace?.id;
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!wsId || !UUID_REGEX.test(wsId)) {
      return NextResponse.json(
        { success: false, error: "Active workspace required." },
        { status: 400 }
      );
    }

    const { id: threadId } = await params;
    const supabase = createServerSupabaseClient();

    // 1. Fetch thread strictly scoped to active workspace
    const { data: thread, error: threadError } = await supabase
      .from("inbox_threads")
      .select(`
        id,
        workspace_id,
        contact_id,
        channel,
        external_thread_id,
        status,
        priority,
        unread_count,
        last_message_at,
        assigned_user_id,
        metadata,
        created_at,
        updated_at,
        contact:contacts!inbox_threads_contact_id_fkey(*)
      `)
      .eq("id", threadId)
      .eq("workspace_id", wsId)
      .maybeSingle();

    if (threadError || !thread) {
      return NextResponse.json(
        { success: false, error: "Thread not found in active workspace." },
        { status: 404 }
      );
    }

    // 2. Fetch messages for thread
    const { data: rawMessages, error: msgError } = await supabase
      .from("inbox_messages")
      .select("*")
      .eq("thread_id", threadId)
      .eq("workspace_id", wsId)
      .order("created_at", { ascending: true });

    if (msgError) {
      console.error("Error fetching inbox messages:", msgError);
    }

    // 3. Fetch checkouts and ledger associated with thread
    const { data: checkouts } = await supabase
      .from("payment_checkouts")
      .select("*")
      .eq("thread_id", threadId)
      .eq("workspace_id", wsId)
      .order("created_at", { ascending: false });

    // The table is closed to browsers. The conversation was checked above.
    const { data: estimate } = await createAdminSupabaseClient()
      .from("estimate_follow_ups")
      .select("sent_at, status")
      .eq("thread_id", threadId)
      .eq("workspace_id", wsId)
      .maybeSingle();

    // 4. Mark unread_count = 0
    if (thread.unread_count > 0) {
      await supabase
        .from("inbox_threads")
        .update({ unread_count: 0 })
        .eq("id", threadId)
        .eq("workspace_id", wsId);
    }

    const contact = (thread as any).contact || {};
    const messages = (rawMessages || []).map((m: any) => ({
      id: m.id,
      threadId: m.thread_id,
      direction: m.direction,
      sender: m.direction === "inbound" ? contact.phone || contact.email || "customer" : "agent",
      senderName: m.metadata?.senderName || (m.direction === "inbound" ? contact.name || "Customer" : "Your team"),
      body: m.content,
      timestamp: m.created_at,
      status: m.delivery_status || "delivered",
      metadata: m.metadata || undefined,
    }));

    const formattedThread = {
      id: thread.id,
      workspaceId: thread.workspace_id,
      contactName: contact.name || "Unknown Contact",
      contactIdentifier: contact.phone || contact.email || thread.metadata?.visitorContact || thread.external_thread_id || "",
      company: contact.company || "",
      channel: thread.channel,
      priority: thread.priority,
      dealStage: contact.deal_stage || thread.metadata?.dealStage || "lead",
      estimatedValue: Number(contact.estimated_value || thread.metadata?.estimatedValue || 0),
      unreadCount: 0,
      assignedSpecialist: thread.metadata?.assignedSpecialist || "AI Sales Specialist",
      lastMessageSnippet: thread.metadata?.lastMessageSnippet || "",
      lastMessageTimestamp: thread.last_message_at,
      metadata: thread.metadata || {},
      messages,
      checkouts: checkouts || [],
      estimate: estimate ? { sentAt: estimate.sent_at, status: estimate.status } : null,
    };

    return NextResponse.json({
      success: true,
      thread: formattedThread,
    });
  } catch (error) {
    console.error("GET /api/inbox/threads/[id] error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const context = await getActiveWorkspaceContext();
    if (!context || !context.user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized." },
        { status: 401 }
      );
    }

    const wsId = context.workspace?.id;
    const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!wsId || !UUID_REGEX.test(wsId)) {
      return NextResponse.json(
        { success: false, error: "Active workspace required." },
        { status: 400 }
      );
    }

    const { id: threadId } = await params;
    const supabase = createServerSupabaseClient();
    const body = await req.json();

    const { data: existing } = await supabase
      .from("inbox_threads")
      .select("id, metadata, priority, status")
      .eq("id", threadId)
      .eq("workspace_id", wsId)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Thread not found." },
        { status: 404 }
      );
    }

    const updatedMetadata = {
      ...(existing.metadata || {}),
      ...(body.metadata || {}),
    };

    // Dedicated operator AI toggle control (Requirement 8)
    if (body.aiBotEnabled !== undefined) {
      const isEnabled = Boolean(body.aiBotEnabled);
      updatedMetadata.aiBotEnabled = isEnabled;
      if (isEnabled) {
        updatedMetadata.humanHandoff = false;
        updatedMetadata.operatorResumedAt = new Date().toISOString();
      } else {
        updatedMetadata.humanHandoff = true;
        updatedMetadata.operatorPausedAt = new Date().toISOString();
      }
    }

    const updatePayload: Record<string, any> = {
      metadata: updatedMetadata,
      updated_at: new Date().toISOString(),
    };

    if (body.priority) updatePayload.priority = body.priority;
    if (body.status) updatePayload.status = body.status;

    const { data: updated, error } = await supabase
      .from("inbox_threads")
      .update(updatePayload)
      .eq("id", threadId)
      .eq("workspace_id", wsId)
      .select("id, metadata, priority, status")
      .single();

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, thread: updated });
  } catch (error: any) {
    console.error("PATCH /api/inbox/threads/[id] error:", error);
    return NextResponse.json({ success: false, error: error?.message || "Internal server error." }, { status: 500 });
  }
}
