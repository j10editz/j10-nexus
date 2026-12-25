import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const CODE_MINUTES = 15;
const PREFIX = "o_";
const hash = (code: string) => createHash("sha256").update(code).digest("hex");

export const isOwnerAlertCode = (param: string) => /^o_[\w-]{32}$/.test(param);

/** A one-time code for one person in one business. A newer code replaces the older one. */
export async function createOwnerAlertCode(admin: SupabaseClient, workspaceId: string, userId: string) {
  const code = PREFIX + randomBytes(24).toString("base64url");
  const { error } = await admin.from("owner_telegram_links").upsert(
    { workspace_id: workspaceId, user_id: userId, code_hash: hash(code), code_expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString() },
    { onConflict: "workspace_id,user_id" },
  );
  if (error) throw new Error(`The Telegram link could not be made: ${error.message}`);
  return code;
}

/** Connects the chat that opened the link. The code works once. Returns the business name, or null. */
export async function connectOwnerAlerts(admin: SupabaseClient, code: string, chatId: string): Promise<string | null> {
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("owner_telegram_links").update({ chat_id: chatId, linked_at: now, code_hash: null, code_expires_at: null })
    .eq("code_hash", hash(code)).gt("code_expires_at", now).select("workspaces(name, brand_name)").maybeSingle();
  if (error) throw new Error(`The Telegram link could not be used: ${error.message}`);
  if (!data) return null;
  const business = data.workspaces as unknown as { name?: string; brand_name?: string } | null;
  return business?.brand_name || business?.name || "your business";
}

/** Sends the alert to the given people who connected Telegram. A person who blocked the bot is disconnected, so the switch tells the truth. */
export async function telegramOwners(
  admin: SupabaseClient,
  userIds: string[],
  alert: { workspaceId: string; title: string; message: string; link: string; quiet?: boolean },
) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;
  const { data, error } = await admin
    .from("owner_telegram_links").select("user_id, chat_id, workspaces(name, brand_name)")
    .eq("workspace_id", alert.workspaceId).in("user_id", userIds).not("chat_id", "is", null);
  if (error) {
    console.error("Owner Telegram links could not be read:", error.message);
    return;
  }
  await Promise.allSettled((data ?? []).map(async (row) => {
    const business = row.workspaces as unknown as { name?: string; brand_name?: string } | null;
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: row.chat_id,
        text: `${business?.brand_name || business?.name || "J10"}: ${alert.title}\n\n${alert.message}`,
        disable_notification: alert.quiet === true,
        // Telegram only takes public https addresses on a button.
        ...(alert.link.startsWith("https://") ? { reply_markup: { inline_keyboard: [[{ text: "Open J10", url: alert.link }]] } } : {}),
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) return;
    console.error("Owner Telegram alert was rejected: HTTP", response.status);
    if (response.status === 403) {
      await admin.from("owner_telegram_links").update({ chat_id: null, linked_at: null }).eq("workspace_id", alert.workspaceId).eq("user_id", row.user_id).eq("chat_id", row.chat_id);
    }
  }));
}
