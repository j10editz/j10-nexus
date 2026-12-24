import { redactPii } from "@/lib/ai/gemini-text";

const QUIET_MS = 15 * 60_000;
const lastSent = new Map<string, number>();

/** Keeps customer details and keys out of the alert: it leaves for Telegram. */
function safe(value: unknown) {
  const text = value instanceof Error ? `${value.name}: ${value.message}` : typeof value === "string" ? value : "unknown error";
  // Links and keys first: hiding a phone number inside a key would leave the rest of the key.
  return redactPii(text.replace(/https?:\/\/\S+/g, "[link]").replace(/[\w.:~+/=-]{20,}/g, "[hidden]")).slice(0, 300);
}

/**
 * Tells the J10 team, on Telegram, that something broke in production.
 * Never throws, and repeats the same problem at most every 15 minutes per server.
 */
export async function reportProblem(where: string, error: unknown): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.J10_ALERT_CHAT_ID?.trim();
  if (!token || !chatId || process.env.VERCEL_ENV !== "production") return;
  const now = Date.now();
  if (now - (lastSent.get(where) ?? 0) < QUIET_MS) return;
  lastSent.set(where, now);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: `J10 problem\nWhere: ${where}\nWhat: ${safe(error)}\n\nDetails are in the Vercel logs.` }),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) console.error("Problem alert was rejected: HTTP", response.status);
  } catch {
    console.error("Problem alert could not be sent.");
  }
}
