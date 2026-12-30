import "server-only";

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unansweredAlert } from "@/lib/ai/telegram-assistant";
import { generateAndSendWhatsAppAIResponse } from "@/lib/ai/whatsapp-assistant";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { chatRange } from "./link";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOUR = 3_600_000;
/** Enough for a real person, too little to burn a business's plan. */
const MESSAGES_PER_HOUR = 40;
const NEW_CHATS_PER_HOUR = 60;

export class ChatError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface WebChat {
  id: string;
  workspaceId: string;
  business: string;
  privacyUrl: string;
  services: string[];
}

export interface ChatLine {
  id: string;
  from: "visitor" | "business";
  text: string;
  at: string;
}

/** Null when the chat does not exist or the business switched it off. Takes the full id or the short address. */
export async function openChat(supabase: SupabaseClient, address: string): Promise<WebChat | null> {
  const range = UUID.test(address) ? { from: address, to: address } : chatRange(address);
  if (!range) return null;
  const { data: found, error } = await supabase
    .from("bot_configurations").select("web_chat_id, web_chat_on, workspace_id, business_name, privacy_policy_url, services, workspaces(name, brand_name)")
    .gte("web_chat_id", range.from).lte("web_chat_id", range.to).limit(2);
  if (error) throw new Error(`The chat could not be read: ${error.message}`);
  // Two businesses with the same code: open neither, so a customer never writes to the wrong one.
  const data = found.length === 1 && found[0].web_chat_on ? found[0] : null;
  if (!data) return null;
  const owner = data.workspaces as unknown as { name?: string; brand_name?: string } | null;
  return {
    id: data.web_chat_id, workspaceId: data.workspace_id, business: data.business_name || owner?.brand_name || owner?.name || "Our team",
    privacyUrl: /^https:\/\//.test(data.privacy_policy_url ?? "") ? data.privacy_policy_url : "/privacy",
    services: [...new Set((Array.isArray(data.services) ? data.services : []).map((service: { name?: unknown }) => String(service?.name ?? "").trim()).filter(Boolean))].slice(0, 40),
  };
}

/** The visitor's browser holds a long random secret. Only its fingerprint is stored. */
const threadKey = (visitor: string) => {
  if (!/^[a-f0-9]{64}$/.test(visitor)) throw new ChatError("Reload the page and try again.", 400);
  return `wc:${createHash("sha256").update(visitor).digest("hex")}`;
};

async function threadOf(supabase: SupabaseClient, chat: WebChat, visitor: string) {
  const { data, error } = await supabase
    .from("inbox_threads").select("id, contact_id, metadata, unread_count")
    .eq("workspace_id", chat.workspaceId).eq("channel", "webchat").eq("external_thread_id", threadKey(visitor)).maybeSingle();
  if (error) throw new Error(`The conversation could not be read: ${error.message}`);
  return data;
}

export async function readChat(supabase: SupabaseClient, chat: WebChat, visitor: string): Promise<ChatLine[]> {
  const thread = await threadOf(supabase, chat, visitor);
  if (!thread) return [];
  const { data, error } = await supabase
    .from("inbox_messages").select("id, direction, content, external_message_id, created_at")
    .eq("workspace_id", chat.workspaceId).eq("thread_id", thread.id).neq("delivery_status", "failed").neq("message_type", "system")
    .order("created_at", { ascending: false }).limit(60);
  if (error) throw new Error(`The messages could not be read: ${error.message}`);
  return data.reverse().map((row) => ({
    // The visitor's own message keeps the id their browser gave it, so it never shows twice.
    id: row.direction === "inbound" ? String(row.external_message_id).split(":").pop()! : row.id, from: row.direction === "inbound" ? "visitor" : "business", text: row.content, at: row.created_at,
  }));
}

/** A phone number or an email, or null when it is neither. */
export function readReach(value: string): { phone: string } | { email: string } | null {
  const text = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text) && text.length <= 120) return { email: text.toLowerCase() };
  const digits = text.replace(/\D/g, "");
  if (!/^\+?[\d\s().-]+$/.test(text) || digits.length < 10 || digits.length > 15) return null;
  return { phone: `+${digits.length === 10 ? `1${digits}` : digits}` };
}

/**
 * A visitor can type anybody's number. So they always become a new contact, and a number that
 * already belongs to a customer is only noted on the conversation, never joined to that customer.
 */
async function startThread(supabase: SupabaseClient, chat: WebChat, visitor: string, name: string, reach: { phone: string } | { email: string }) {
  const { count, error: notCounted } = await supabase
    .from("inbox_threads").select("id", { count: "exact", head: true })
    .eq("workspace_id", chat.workspaceId).eq("channel", "webchat").gte("created_at", new Date(Date.now() - HOUR).toISOString());
  if (notCounted) throw new Error(`Chats could not be counted: ${notCounted.message}`);
  if ((count ?? 0) >= NEW_CHATS_PER_HOUR) throw new ChatError("Many people are writing right now. Try again in a few minutes.", 429);

  const typed = "phone" in reach ? reach.phone : reach.email;
  const known = supabase.from("contacts").select("id").eq("workspace_id", chat.workspaceId);
  const { data: taken, error: notChecked } = "phone" in reach
    // Saved numbers can look like (305) 555-0177, so only the digits and their order are compared.
    ? await known.ilike("phone", `%${reach.phone.slice(-10).split("").join("%")}`).limit(1)
    : await known.ilike("email", reach.email.replace(/[\\%_]/g, "\\$&")).limit(1);
  if (notChecked) throw new Error(`Customers could not be checked: ${notChecked.message}`);

  const { data: contact, error: noContact } = await supabase
    .from("contacts")
    .insert({ workspace_id: chat.workspaceId, name, first_name: name.split(/\s+/)[0], ...(taken?.length ? {} : reach), source: "webchat", deal_stage: "lead", type: "Lead", status: "New" })
    .select("id").single();
  if (noContact) throw new Error(`The visitor could not be saved: ${noContact.message}`);
  const { data: thread, error } = await supabase
    .from("inbox_threads")
    .insert({ workspace_id: chat.workspaceId, contact_id: contact.id, channel: "webchat", external_thread_id: threadKey(visitor), metadata: { contactName: name, visitorContact: typed } })
    .select("id, contact_id, metadata, unread_count").single();
  if (!error) return thread;
  await supabase.from("contacts").delete().eq("id", contact.id).eq("workspace_id", chat.workspaceId);
  // Two first messages at once: the other one made the conversation.
  const other = error.code === "23505" ? await threadOf(supabase, chat, visitor) : null;
  if (!other) throw new Error(`The conversation could not be started: ${error.message}`);
  return other;
}

export async function receiveChat(
  supabase: SupabaseClient,
  chat: WebChat,
  message: { visitor: string; key: string; text: string; name?: string; reach?: string; quote?: { service: string } },
) {
  const typed = message.text.trim().slice(0, 1000);
  const service = message.quote && chat.services.includes(message.quote.service) ? `: ${message.quote.service}` : "";
  const text = message.quote && typed ? `Quote request${service}\n${typed}` : typed;
  if (!text || !UUID.test(message.key)) throw new ChatError("Write a message first.", 400);
  let thread = await threadOf(supabase, chat, message.visitor);
  if (!thread) {
    const name = (message.name ?? "").replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
    const reach = readReach(message.reach ?? "");
    if (!name) throw new ChatError("Add your name.", 400);
    if (!reach) throw new ChatError("Add a phone number or an email.", 400);
    thread = await startThread(supabase, chat, message.visitor, name, reach);
  }
  const { count, error: notCounted } = await supabase
    .from("inbox_messages").select("id", { count: "exact", head: true })
    .eq("workspace_id", chat.workspaceId).eq("thread_id", thread.id).eq("direction", "inbound").gte("created_at", new Date(Date.now() - HOUR).toISOString());
  if (notCounted) throw new Error(`Messages could not be counted: ${notCounted.message}`);
  if ((count ?? 0) >= MESSAGES_PER_HOUR) throw new ChatError("That is a lot of messages. Please wait a little.", 429);

  const externalId = `webchat:${thread.id}:${message.key}`;
  const now = new Date().toISOString();
  const { error } = await supabase.from("inbox_messages").insert({
    workspace_id: chat.workspaceId, thread_id: thread.id, direction: "inbound", provider: "webchat", external_message_id: externalId,
    content: text, delivery_status: "delivered", message_type: "text", metadata: { channel: "webchat" }, created_at: now,
  });
  // Sent twice by a bad connection: the first one is being answered.
  if (error?.code === "23505") return;
  if (error) throw new Error(`The message could not be saved: ${error.message}`);
  await supabase
    .from("inbox_threads")
    .update({ last_message_at: now, updated_at: now, unread_count: (thread.unread_count ?? 0) + 1, status: "active", metadata: { ...thread.metadata, lastMessageSnippet: text.slice(0, 140) } })
    .eq("id", thread.id).eq("workspace_id", chat.workspaceId);

  // A price is the business's to give, so a quote request waits for a person.
  if (message.quote) {
    await alertWorkspaceOwners(supabase, {
      workspaceId: chat.workspaceId, type: "estimate", title: "New quote request",
      message: "Someone asked for a price on your website. Open your inbox to reply.", dedupeKey: `quote:${externalId}`,
    });
    return;
  }

  try {
    const result = await generateAndSendWhatsAppAIResponse({
      supabase, channel: "webchat", workspaceId: chat.workspaceId, integrationId: "", threadId: thread.id, recipientPhone: "",
      inboundText: text, senderName: String(thread.metadata?.contactName ?? "Visitor"), inboundWamid: externalId,
    });
    if (result.deliveryStatus === "failed" && !result.skippedReason) throw new Error(result.error || "send failed");
  } catch (failure) {
    // The message is saved, so the visitor is told the team has it, and the team is told to answer.
    console.error("[Website chat] No reply was sent:", failure instanceof Error ? failure.message : "unknown error");
    await alertWorkspaceOwners(supabase, unansweredAlert(chat.workspaceId, thread.id));
  }
}
