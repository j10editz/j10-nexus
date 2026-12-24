import { NextResponse, after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { IntegrationConnection } from "@/types/integration";
import { processWhatsAppAiJobsOnce } from "@/lib/whatsapp/ai-worker";
import { persistCanonicalWhatsAppInbound } from "@/lib/omnichannel/provider-contract";
import { optOutRequest } from "@/lib/messaging/opt-out";

/** Provider payloads have no fixed shape. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export interface ProcessWhatsAppPayloadOptions {
  supabase: SupabaseClient;
  connection: IntegrationConnection;
  endpoint: { id: string; integrationId?: string; endpointKey?: string };
  payload: Record<string, Json>;
  requestUrl: string;
}

/**
 * Reusable durable pipeline for WhatsApp Inbound & Status webhooks.
 *
 * Pipeline:
 * 1. Status Callbacks -> Update delivery_status in inbox_messages.
 * 2. Inbound Messages ->
 *    a. Extract wamid, fromPhone, textBody, contactName.
 *    b. Handle unsupported message types safely without AI invocation.
 *    c. Verify wamid idempotency in inbox_messages (reject or deduplicate).
 *    d. Stage 1 Lead Intake & Contact persistence.
 *    e. Unified Inbox Thread & Message persistence.
 *    f. Durable Outbox Enqueue: whatsapp_ai_jobs (never acknowledge unqueued messages).
 *    g. Low-latency accelerator using Next.js after().
 *    h. Fast 200 acknowledgement with { success: true, accepted: true, wamid, threadId, jobId }.
 */
export async function processWhatsAppPayload({
  supabase,
  connection,
  endpoint,
  payload,
  requestUrl,
}: ProcessWhatsAppPayloadOptions): Promise<Response> {
  const workspaceId = connection.workspaceId;
  // Meta can put several entries, changes, messages and statuses in one delivery.
  const values: Array<Record<string, Json>> = (Array.isArray(payload.entry) ? payload.entry : [])
    .flatMap((entry: Json) => (Array.isArray(entry?.changes) ? entry.changes : []))
    .map((change: Json) => change?.value || {});
  const statuses = values.flatMap((value) => (Array.isArray(value.statuses) ? value.statuses : []));
  const messages = values.flatMap((value) =>
    (Array.isArray(value.messages) ? value.messages : []).map((message: Json) => ({ value, message }))
  );
  let failed = 0;

  // 1. Handle Meta Delivery / Status Callbacks
  for (const st of statuses) {
    if (typeof st?.id !== "string" || !DELIVERY_STATUSES.has(st?.status)) continue;
    const { error } = await supabase
      .from("inbox_messages")
      .update({ delivery_status: st.status, updated_at: new Date().toISOString() })
      .eq("workspace_id", workspaceId)
      .eq("external_message_id", st.id);
    if (error) {
      failed++;
      console.error("[WhatsApp Webhook] Delivery status was not saved code:", error.code || "DB_ERROR");
    }
  }

  // 2. Handle Inbound WhatsApp Messages
  const responses: Response[] = [];
  for (const { value, message } of messages) {
    try {
      responses.push(await ingestWhatsAppMessage({ supabase, workspaceId, endpoint, value, message, requestUrl }));
    } catch (error) {
      if (messages.length === 1) throw error;
      failed++;
      console.error("[WhatsApp Webhook] One message in a batch was not saved:", error instanceof Error ? error.message : "unknown error");
    }
  }
  const rejected = responses.find((response) => response.status >= 500);
  if (rejected) return rejected;
  // Meta sends the whole delivery again; everything already saved is recognised.
  if (failed) {
    return NextResponse.json({ error: "Part of this delivery could not be saved." }, { status: 500 });
  }
  if (responses.length === 1) return responses[0];
  return NextResponse.json(
    {
      success: true,
      accepted: true,
      event: responses.length ? "messages" : statuses.length ? "status_callback" : "whatsapp_generic_event",
    },
    { status: 200 }
  );
}

const DELIVERY_STATUSES = new Set(["sent", "delivered", "read", "failed"]);

async function ingestWhatsAppMessage({
  supabase,
  workspaceId,
  endpoint,
  value,
  message,
  requestUrl,
}: Pick<ProcessWhatsAppPayloadOptions, "supabase" | "endpoint" | "requestUrl"> & {
  workspaceId: string;
  value: Record<string, Json>;
  message: Record<string, Json>;
}): Promise<Response> {
  const contacts = Array.isArray(value.contacts) ? value.contacts : [];
  const wamid = typeof message.id === "string" ? message.id.trim() : null;
  const fromPhone = typeof message.from === "string" ? message.from.trim() : null;
  const messageType = typeof message.type === "string" ? message.type : "unknown";
  const sender = contacts.find((contact: Json) => contact?.wa_id === fromPhone) ?? contacts[0];
  const contactName = (sender?.profile?.name as string | undefined) || "WhatsApp User";

  if (!wamid || !fromPhone) {
    return NextResponse.json(
      { success: true, accepted: true, ignored: true, reason: "missing_wamid_or_sender" },
      { status: 200 }
    );
  }

  // Handle unsupported message types (e.g. image, video, audio, sticker) safely
  if (messageType !== "text") {
    const fallbackContent = `[${messageType} message]`;

    const { data: existingUnsupported } = await supabase
      .from("inbox_messages")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("external_message_id", wamid)
      .maybeSingle();

    if (!existingUnsupported) {
      const { data: existingThread } = await supabase
        .from("inbox_threads")
        .select("id, unread_count")
        .eq("workspace_id", workspaceId)
        .eq("channel", "whatsapp")
        .eq("external_thread_id", fromPhone)
        .maybeSingle();

      let threadId: string;
      if (existingThread) {
        threadId = existingThread.id;
        await supabase
          .from("inbox_threads")
          .update({
            last_message_at: new Date().toISOString(),
            unread_count: (existingThread.unread_count || 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq("id", threadId)
          .eq("workspace_id", workspaceId);
      } else {
        const { data: newTh, error: newThError } = await supabase
          .from("inbox_threads")
          .insert({
            workspace_id: workspaceId,
            channel: "whatsapp",
            external_thread_id: fromPhone,
            status: "active",
            priority: "medium",
            unread_count: 1,
            last_message_at: new Date().toISOString(),
            metadata: {
              senderName: contactName,
              integrationId: endpoint.integrationId,
            },
          })
          .select("id")
          .single();
        if (newThError || !newTh) throw new Error("Failed to create WhatsApp inbox thread.");
        threadId = newTh.id;
      }

      const { error: messageError } = await supabase.from("inbox_messages").insert({
        workspace_id: workspaceId,
        thread_id: threadId,
        direction: "inbound",
        provider: "whatsapp",
        external_message_id: wamid,
        content: fallbackContent,
        delivery_status: "delivered",
        idempotency_key: `wamid_${wamid}`,
        created_at: new Date().toISOString(),
      });
      if (messageError && messageError.code !== "23505") {
        throw new Error("Failed to save WhatsApp message.");
      }
    }

    return NextResponse.json(
      {
        success: true,
        accepted: true,
        event: "unsupported_message_type_ignored",
        messageType,
      },
      { status: 200 }
    );
  }

  const textBody =
    typeof message.text?.body === "string" ? message.text.body.trim() : "";

  // 3. Idempotency Check on provider message ID (wamid)
  const { data: existingMsg, error: existingError } = await supabase
    .from("inbox_messages")
    .select("id, content, thread_id")
    .eq("workspace_id", workspaceId)
    .eq("external_message_id", wamid)
    .maybeSingle();

  if (existingError) throw new Error("Failed to check for an earlier WhatsApp delivery.");

  if (existingMsg && existingMsg.content !== textBody) {
    return NextResponse.json(
      {
        success: true,
        accepted: true,
        quarantined: true,
        reason: "wamid_payload_conflict",
      },
      { status: 200 }
    );
  }

  let origin = "https://j10-nexus.vercel.app";
  try {
    origin = new URL(requestUrl).origin;
  } catch {}

  // A repeated delivery still queues the AI job below, in case the first try stopped before it.
  let threadId: string = existingMsg?.thread_id ?? "";
  if (!threadId) {
    // 4. Stage 1 Lead Intake & Contact Persistence
    let contactId: string | null = null;

    try {
      const intakeResult = await persistCanonicalWhatsAppInbound(supabase, {
        workspaceId,
        payload: { entry: [{ changes: [{ value: { ...value, contacts: sender ? [sender] : [], messages: [message] } }] }] },
        origin,
      });
      contactId =
        typeof intakeResult?.contact_id === "string" ? intakeResult.contact_id : null;
    } catch (intakeErr) {
      // An opt-out that was not recorded must be delivered again.
      if (optOutRequest(textBody) === "stop") throw intakeErr;
      console.warn("[WhatsApp Webhook] Canonical lead intake notice stage: lead_intake");
    }

    // 5. Unified Inbox Thread & Message Persistence
    const { data: existingThread } = await supabase
      .from("inbox_threads")
      .select("id, unread_count, metadata, contact_id")
      .eq("workspace_id", workspaceId)
      .eq("channel", "whatsapp")
      .eq("external_thread_id", fromPhone)
      .maybeSingle();

    if (existingThread) {
      threadId = existingThread.id;
      await supabase
        .from("inbox_threads")
        .update({
          last_message_at: new Date().toISOString(),
          unread_count: (existingThread.unread_count || 0) + 1,
          contact_id: existingThread.contact_id ?? contactId,
          metadata: {
            ...(existingThread.metadata || {}),
            lastMessageSnippet: textBody.slice(0, 100),
            senderName: contactName,
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", threadId)
        .eq("workspace_id", workspaceId);
    } else {
      const { data: newThread, error: thError } = await supabase
        .from("inbox_threads")
        .insert({
          workspace_id: workspaceId,
          contact_id: contactId,
          channel: "whatsapp",
          external_thread_id: fromPhone,
          status: "active",
          priority: "medium",
          unread_count: 1,
          last_message_at: new Date().toISOString(),
          metadata: {
            senderName: contactName,
            lastMessageSnippet: textBody.slice(0, 100),
            integrationId: endpoint.integrationId,
          },
        })
        .select("id")
        .single();

      if (thError || !newThread) {
        throw new Error(`Failed to create WhatsApp inbox thread.`);
      }
      threadId = newThread.id;
    }

    const { error: messageError } = await supabase.from("inbox_messages").insert({
      workspace_id: workspaceId,
      thread_id: threadId,
      direction: "inbound",
      provider: "whatsapp",
      external_message_id: wamid,
      content: textBody,
      delivery_status: "delivered",
      idempotency_key: `wamid_${wamid}`,
      created_at: new Date().toISOString(),
    });
    if (messageError && messageError.code !== "23505") {
      throw new Error("Failed to save WhatsApp message.");
    }
  }

  // 6. Durable Outbox Enqueue: whatsapp_ai_jobs
  const aiJobIdempotencyKey = `whatsapp-ai:${workspaceId}:${wamid}`;
  const { data: jobData, error: jobError } = await supabase
    .from("whatsapp_ai_jobs")
    .insert({
      workspace_id: workspaceId,
      integration_id: endpoint.integrationId || null,
      thread_id: threadId,
      recipient_phone: fromPhone,
      inbound_text: textBody,
      sender_name: contactName,
      inbound_wamid: wamid,
      idempotency_key: aiJobIdempotencyKey,
      status: "pending",
      next_attempt_at: new Date().toISOString(),
    })
    .select("id")
    .maybeSingle();

  if (jobError) {
    if (
      jobError.code === "23505" ||
      jobError.message?.includes("unique") ||
      jobError.message?.includes("duplicate")
    ) {
      return NextResponse.json(
        {
          success: true,
          accepted: true,
          duplicate: true,
          wamid,
        },
        { status: 200 }
      );
    }

    console.error("[WhatsApp Webhook] Durable AI job enqueue failed code:", jobError.code || "DB_ERROR");
    return NextResponse.json(
      { error: "Internal enqueue failure: message could not be durably queued" },
      { status: 500 }
    );
  }

  // 7. Low-latency accelerator using Next.js after()
  try {
    after(async () => {
      try {
        const workerSecret =
          process.env.WHATSAPP_WORKER_SECRET?.trim() ||
          process.env.TELEGRAM_WORKER_SECRET?.trim();

        if (workerSecret) {
          await fetch(`${origin}/api/workers/whatsapp-ai`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${workerSecret}`,
              "Content-Type": "application/json",
            },
          });
        } else {
          await processWhatsAppAiJobsOnce(supabase, { limit: 1, leaseSeconds: 120 });
        }
      } catch (accelErr) {
        console.warn("[WhatsApp Webhook] Low-latency after() worker notice stage: worker_trigger");
      }
    });
  } catch {
    // In non-supported contexts, outbox guarantees durability
  }

  return NextResponse.json(
    {
      success: true,
      accepted: true,
      wamid,
      threadId,
      jobId: jobData?.id,
      ...(existingMsg ? { duplicate: true } : {}),
    },
    { status: 200 }
  );
}
