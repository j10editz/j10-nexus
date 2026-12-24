import { NextResponse } from "next/server";
import { getActiveWorkspaceContext } from "@/lib/workspaces/server";
import { createServerSupabaseClient } from "@/lib/auth";

export async function POST(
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
    const body = await req.json();
    const {
      body: messageText,
      direction = "outbound",
      agentName = context.profile?.display_name || context.user.email || "Team member",
      stripePayment,
      externalMessageId,
    } = body;

    if (!messageText || typeof messageText !== "string" || !messageText.trim()) {
      return NextResponse.json(
        { success: false, error: "Message content cannot be empty." },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient();

    // 1. Verify thread belongs to active workspace
    const { data: thread, error: threadError } = await supabase
      .from("inbox_threads")
      .select("id, workspace_id, channel, external_thread_id, contact_id, metadata, unread_count")
      .eq("id", threadId)
      .eq("workspace_id", wsId)
      .maybeSingle();

    if (threadError || !thread) {
      return NextResponse.json(
        { success: false, error: "Thread not found in active workspace." },
        { status: 404 }
      );
    }

    // 2. Idempotency check for external messages
    if (externalMessageId) {
      const { data: existing } = await supabase
        .from("inbox_messages")
        .select("id, thread_id, direction, content, created_at, delivery_status")
        .eq("workspace_id", wsId)
        .eq("external_message_id", externalMessageId)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({
          success: true,
          idempotent: true,
          message: {
            id: existing.id,
            threadId: existing.thread_id,
            direction: existing.direction,
            body: existing.content,
            timestamp: existing.created_at,
            status: existing.delivery_status,
          },
        });
      }
    }

    // Every other customer channel goes through the dispatcher, which really sends
    // the message and saves what happened to it.
    if (direction === "outbound" && !["telegram", "crm"].includes(thread.channel)) {
      const { data: contact } = thread.contact_id
        ? await supabase
            .from("contacts")
            .select("phone, email")
            .eq("id", thread.contact_id)
            .eq("workspace_id", wsId)
            .maybeSingle()
        : { data: null };
      const recipient =
        thread.channel === "email"
          ? contact?.email
          : ["whatsapp", "sms"].includes(thread.channel)
            ? contact?.phone
            : null;

      const { dispatchOmnichannelMessage } = await import("@/lib/omnichannel/dispatch");
      const sent = await dispatchOmnichannelMessage(supabase, {
        workspaceId: wsId,
        threadId,
        channel: thread.channel,
        recipient: recipient || thread.external_thread_id || "",
        body: messageText.trim(),
        senderName: agentName,
        senderUserId: context.user.id,
        metadata: stripePayment
          ? {
              stripeCheckoutUrl: stripePayment.checkoutUrl,
              amount: stripePayment.amount,
              currency: "USD",
              productName: stripePayment.productName,
            }
          : {},
      });

      return NextResponse.json(
        {
          success: sent.success,
          error: sent.error,
          message: {
            id: sent.messageId,
            threadId,
            direction,
            sender: "agent",
            senderName: agentName,
            body: messageText.trim(),
            timestamp: new Date().toISOString(),
            status: sent.success ? sent.deliveryStatus : "failed",
          },
        },
        { status: sent.success ? 200 : 502 }
      );
    }

    // Replying by hand stays possible after the monthly limit, but needs an active plan.
    const isTelegramReply = direction === "outbound" && thread.channel === "telegram";
    if (isTelegramReply) {
      const { assertWorkspaceEntitlement, BillingRequiredError } = await import("@/lib/billing/entitlements");
      try {
        await assertWorkspaceEntitlement(supabase, wsId, { requiredMessages: 0 });
      } catch (billingErr) {
        if (!(billingErr instanceof BillingRequiredError)) throw billingErr;
        return NextResponse.json({ success: false, error: billingErr.message }, { status: 402 });
      }
    }

    // 3. Persist message
    const metadata: Record<string, any> = {
      senderName: agentName,
    };
    if (stripePayment) {
      metadata.stripeCheckoutUrl = stripePayment.checkoutUrl;
      metadata.amount = stripePayment.amount;
      metadata.currency = "USD";
      metadata.productName = stripePayment.productName;
    }

    const { data: newMsg, error: msgError } = await supabase
      .from("inbox_messages")
      .insert({
        workspace_id: wsId,
        thread_id: threadId,
        direction,
        provider: thread.channel === "telegram" ? "telegram" : "internal",
        external_message_id: externalMessageId || null,
        content: messageText.trim(),
        delivery_status: isTelegramReply ? "pending" : "sent",
        message_type: stripePayment ? "payment_request" : "text",
        metadata,
      })
      .select("*")
      .single();

    if (msgError || !newMsg) {
      console.error("Failed to insert message:", msgError);
      return NextResponse.json(
        { success: false, error: "Failed to persist message." },
        { status: 500 }
      );
    }

    // 4. If outbound reply on a Telegram thread, dispatch via Telegram Bot API
    if (isTelegramReply) {
      const recipientChatId = thread.metadata?.telegram_chat_id || thread.external_thread_id;
      let deliveryStatus = "failed";
      let deliveryError: string | null = "This conversation has no Telegram chat to send to.";
      if (recipientChatId) {
        try {
          const { resolveWorkspaceChannelCredentials, sendChannelProviderMessage } = await import("@/lib/omnichannel/dispatch");
          const { credentials } = await resolveWorkspaceChannelCredentials(supabase, wsId, "telegram");
          const dispatchResult = await sendChannelProviderMessage({
            channel: "telegram",
            recipient: recipientChatId,
            body: messageText.trim(),
            credentials,
          });

          deliveryStatus = dispatchResult.status === "sent" ? "sent" : "failed";
          deliveryError = dispatchResult.error || (deliveryStatus === "failed" ? "Telegram did not accept the message." : null);
          newMsg.external_message_id = dispatchResult.externalId || null;
        } catch (dispatchErr) {
          console.error("Telegram outbound dispatch error:", dispatchErr);
          deliveryError = "Telegram could not be reached.";
        }
      }
      newMsg.delivery_status = deliveryStatus;
      await supabase
        .from("inbox_messages")
        .update({
          delivery_status: deliveryStatus,
          external_message_id: newMsg.external_message_id,
          last_delivery_error: deliveryError,
          metadata: { ...metadata, dispatchError: deliveryError },
        })
        .eq("id", newMsg.id)
        .eq("workspace_id", wsId);

      if (deliveryStatus === "failed") {
        return NextResponse.json({ success: false, error: deliveryError }, { status: 502 });
      }
    }

    // 5. Update thread timestamp, snippet, and unread count
    const updatedSnippet = messageText.trim().slice(0, 200);
    const updatedMetadata = {
      ...(thread.metadata || {}),
      lastMessageSnippet: updatedSnippet,
    };

    await supabase
      .from("inbox_threads")
      .update({
        last_message_at: new Date().toISOString(),
        metadata: updatedMetadata,
        unread_count: direction === "inbound" ? (thread.unread_count || 0) + 1 : 0,
      })
      .eq("id", threadId)
      .eq("workspace_id", wsId);

    if (direction === "outbound") {
      const { recordFirstResponseDelivered } = await import("@/lib/omnichannel/sla");
      await recordFirstResponseDelivered(supabase, wsId, threadId);
    }

    return NextResponse.json({
      success: true,
      message: {
        id: newMsg.id,
        threadId: newMsg.thread_id,
        direction: newMsg.direction,
        sender: direction === "inbound" ? "customer" : "agent",
        senderName: agentName,
        body: newMsg.content,
        timestamp: newMsg.created_at,
        status: newMsg.delivery_status,
        metadata: newMsg.metadata,
      },
    });
  } catch (error) {
    console.error("POST /api/inbox/threads/[id]/messages error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error." },
      { status: 500 }
    );
  }
}
