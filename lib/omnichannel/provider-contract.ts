import "server-only";

import { createHash } from "node:crypto";

/**
 * Provider-neutral inbound envelope. Provider adapters may only populate this
 * shape after their provider-specific signature check has succeeded.
 */
export type OmnichannelProvider =
  | "website"
  | "telegram"
  | "meta"
  | "whatsapp"
  | "gmail";

export type OmnichannelChannel =
  | "website"
  | "webchat"
  | "telegram"
  | "instagram"
  | "messenger"
  | "whatsapp"
  | "email";

export type InboundMessageEnvelope = Readonly<{
  provider: OmnichannelProvider;
  channel: OmnichannelChannel;
  workspaceId: string;
  externalAccountId: string;
  externalConversationId: string;
  externalContactId: string;
  externalMessageId: string;
  direction: "inbound";
  senderIdentity: Readonly<{ id: string; displayName?: string; email?: string; phone?: string }>;
  recipientIdentity: Readonly<{ id: string; displayName?: string }>;
  text: string;
  media: readonly Readonly<{ providerMediaId: string; mimeType?: string; url?: string }> [];
  replyToExternalMessageId?: string;
  deliveryStatus: "received" | "delivered";
  receivedAt: string;
  sentAt?: string;
  rawPayloadReference: string;
}>;

function required(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${name} is required.`);
  return value.trim();
}

function stringRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

/** Converts a verified Telegram Update to the common inbound envelope. */
export function adaptVerifiedTelegramUpdate(args: {
  workspaceId: string;
  externalAccountId: string;
  update: unknown;
  rawPayloadReference: string;
  receivedAt?: string;
}): InboundMessageEnvelope {
  const update = stringRecord(args.update);
  const message = stringRecord(update.message ?? update.edited_message);
  const chat = stringRecord(message.chat);
  const sender = stringRecord(message.from);
  const messageId = required(message.message_id === undefined ? undefined : String(message.message_id), "Telegram message id");
  const conversationId = required(chat.id === undefined ? undefined : String(chat.id), "Telegram chat id");
  const contactId = required(sender.id === undefined ? undefined : String(sender.id), "Telegram sender id");
  const text = typeof message.text === "string" ? message.text.trim() : "";
  if (!text) throw new Error("Telegram message text is required.");
  const senderName = [sender.first_name, sender.last_name].filter((part) => typeof part === "string" && part.trim()).join(" ") || undefined;
  const timestamp = typeof message.date === "number" ? new Date(message.date * 1000).toISOString() : undefined;

  return {
    provider: "telegram",
    channel: "telegram",
    workspaceId: required(args.workspaceId, "Workspace"),
    externalAccountId: required(args.externalAccountId, "Telegram account"),
    externalConversationId: conversationId,
    externalContactId: contactId,
    externalMessageId: messageId,
    direction: "inbound",
    senderIdentity: { id: contactId, displayName: senderName },
    recipientIdentity: { id: required(args.externalAccountId, "Telegram account") },
    text,
    media: [],
    replyToExternalMessageId: message.reply_to_message && typeof stringRecord(message.reply_to_message).message_id === "number"
      ? String(stringRecord(message.reply_to_message).message_id)
      : undefined,
    deliveryStatus: "received",
    receivedAt: args.receivedAt ?? new Date().toISOString(),
    sentAt: timestamp,
    rawPayloadReference: required(args.rawPayloadReference, "Raw payload reference"),
  };
}

/** Stable database idempotency material; it deliberately includes tenant and provider account. */
export function inboundReceiptKey(envelope: InboundMessageEnvelope): string {
  return createHash("sha256").update(JSON.stringify({
    workspaceId: envelope.workspaceId,
    provider: envelope.provider,
    externalAccountId: envelope.externalAccountId,
    externalMessageId: envelope.externalMessageId,
  })).digest("hex");
}

/**
 * Atomically persists a verified incoming Telegram message into Stage 1 canonical records:
 * contact, contact identity (telegram), lead intake, inbox thread, inbox message, and lead.received outbox.
 */
export async function persistCanonicalTelegramInbound(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  args: {
    workspaceId: string;
    threadId: string;
    update: unknown;
    origin: string;
    defer?: (task: () => Promise<unknown>) => void;
  }
) {
  const { recordCanonicalLeadIntake } = await import("@/lib/leads/intake");
  const update = stringRecord(args.update);
  const message = stringRecord(
    update.message ??
    update.edited_message ??
    update.business_message ??
    update.edited_business_message
  );
  const chat = stringRecord(message.chat);
  const sender = stringRecord(message.from);

  if (!message.text || typeof message.text !== "string" || !message.text.trim()) {
    return null;
  }

  // One lead per conversation: the thread already has a contact after the first message.
  const { data: thread, error: threadError } = await supabase
    .from("inbox_threads")
    .select("contact_id")
    .eq("id", args.threadId)
    .eq("workspace_id", args.workspaceId)
    .maybeSingle();
  if (threadError || !thread) throw new Error("J10 could not load this Telegram conversation.");
  if (thread.contact_id) return null;

  const senderName = [sender.first_name, sender.last_name]
    .filter((part) => typeof part === "string" && part.trim())
    .join(" ") || (typeof sender.username === "string" ? `@${sender.username}` : "Telegram User");

  const messageId = message.message_id !== undefined ? String(message.message_id) : undefined;
  const chatId = chat.id !== undefined ? String(chat.id) : undefined;
  const senderId = sender.id !== undefined ? String(sender.id) : undefined;
  const businessConnectionId =
    (message.business_connection_id as string) ||
    (update.business_connection_id as string) ||
    undefined;

  const idempotencyKey = `tg_${args.workspaceId}_${chatId || senderId}_${messageId}`;

  const text = message.text.trim();
  let intakeError: unknown = null;
  const lead = await recordCanonicalLeadIntake(
    supabase,
    {
      workspaceId: args.workspaceId,
      source: "telegram",
      // The message is already in the inbox; the "telegram" channel would store it a second time.
      channel: "crm",
      name: senderName,
      email: null,
      phone: null,
      message: text.startsWith("/start") ? "Started the Telegram chat." : text,
      sourceEventId: idempotencyKey,
      idempotencyKey,
      metadata: {
        telegram_user_id: senderId,
        telegram_chat_id: chatId,
        telegram_username: sender.username,
        ...(businessConnectionId ? { business_connection_id: businessConnectionId } : {}),
      },
    },
    args.origin,
    args.defer
  ).catch((error: unknown) => {
    intakeError = error;
    return null;
  });

  // The lead can be saved even when its automation fails, so link whatever was stored.
  const { data: stored } = await supabase
    .from("lead_intakes")
    .select("contact_id")
    .eq("workspace_id", args.workspaceId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (stored?.contact_id) {
    const { error } = await supabase
      .from("inbox_threads")
      .update({ contact_id: stored.contact_id })
      .eq("id", args.threadId)
      .eq("workspace_id", args.workspaceId);
    if (error) throw new Error("J10 could not link this conversation to its contact.");
  }
  if (intakeError) throw intakeError;
  return lead;
}

/**
 * Atomically persists a verified incoming WhatsApp message into Stage 1 canonical records:
 * contact, contact identity (phone), lead intake, inbox thread, inbox message, and lead.received outbox.
 * Inbound inquiries do NOT automatically grant marketing consent.
 */
export async function persistCanonicalWhatsAppInbound(
  supabase: import("@supabase/supabase-js").SupabaseClient,
  args: {
    workspaceId: string;
    payload: Record<string, unknown>;
    origin: string;
  }
) {
  const { recordCanonicalLeadIntake } = await import("@/lib/leads/intake");
  const { optOutRequest } = await import("@/lib/messaging/opt-out");

  const entry = Array.isArray(args.payload.entry) ? (args.payload.entry[0] as Record<string, unknown> | undefined) : undefined;
  const change = Array.isArray(entry?.changes) ? (entry?.changes[0] as Record<string, unknown> | undefined) : undefined;
  const value = (change?.value && typeof change.value === "object" ? change.value : {}) as Record<string, unknown>;

  const message = Array.isArray(value.messages) ? (value.messages[0] as Record<string, unknown> | undefined) : undefined;
  if (!message) {
    return null;
  }

  // Only text messages create AI / lead responses in this vertical slice
  const messageType = typeof message.type === "string" ? message.type : "unknown";
  const messageText = messageType === "text" && message.text && typeof message.text === "object"
    ? String((message.text as Record<string, unknown>).body || "").trim()
    : "";

  if (!messageText) {
    return null;
  }

  const rawFrom = typeof message.from === "string" ? message.from.trim() : "";
  const digits = rawFrom.replace(/\D/g, "");
  const normalizedPhone = digits.length >= 7 ? `+${digits}` : null;

  const contactsList = Array.isArray(value.contacts) ? value.contacts : [];
  const senderContact = contactsList.length > 0 && typeof contactsList[0] === "object"
    ? (contactsList[0] as Record<string, unknown>)
    : null;
  const profile = senderContact?.profile && typeof senderContact.profile === "object"
    ? (senderContact.profile as Record<string, unknown>)
    : null;
  const profileName = typeof profile?.name === "string" ? profile.name.trim() : "";

  const senderName = profileName || normalizedPhone || "WhatsApp User";
  const messageId = typeof message.id === "string" ? message.id.trim() : undefined;
  const idempotencyKey = `wa_${args.workspaceId}_${rawFrom}_${messageId || Date.now()}`;

  return await recordCanonicalLeadIntake(
    supabase,
    {
      workspaceId: args.workspaceId,
      source: "whatsapp",
      // The webhook stores the message itself; the "whatsapp" channel would store it a second time.
      channel: "crm",
      name: senderName,
      email: null,
      phone: normalizedPhone,
      message: messageText,
      sourceEventId: messageId,
      idempotencyKey,
      consents: [
        {
          status: optOutRequest(messageText) === "stop" ? "revoked" : "not_provided",
          communicationChannel: "whatsapp",
          purpose: "marketing",
          disclosureVersion: "v1",
          // Fixed per message, so a repeated delivery matches the first one.
          capturedAt: Number(message.timestamp) > 0 ? new Date(Number(message.timestamp) * 1000).toISOString() : undefined,
          captureSource: "inbound_whatsapp_message",
        },
      ],
      metadata: {
        whatsapp_message_id: messageId,
        whatsapp_from: rawFrom,
        whatsapp_profile_name: profileName || null,
        whatsapp_timestamp: message.timestamp || null,
      },
    },
    args.origin
  );
}
