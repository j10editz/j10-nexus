import { NextResponse } from "next/server";
import { callGeminiAPI } from "@/lib/ai/telegram-assistant";
import { answerFromRecords, nextQuestion, PRODUCT_GUIDE, setupSteps, type AssistantSnapshot } from "@/lib/assistant/answer";
import { createServerSupabaseClient } from "@/lib/auth";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";

const CHANNELS: Record<string, string> = {
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  "whatsapp-business": "WhatsApp",
  twilio: "SMS",
};
const MAX_AI_QUESTIONS_PER_HOUR = 20;
const aiQuestions = new Map<string, { count: number; resetAt: number }>();

/** Per server instance: a brake on cost, not an exact quota. */
function mayUseAi(workspaceId: string) {
  const now = Date.now();
  const entry = aiQuestions.get(workspaceId);
  if (!entry || entry.resetAt < now) {
    aiQuestions.set(workspaceId, { count: 1, resetAt: now + 3_600_000 });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_AI_QUESTIONS_PER_HOUR;
}

async function loadSnapshot(workspaceId: string): Promise<AssistantSnapshot> {
  // The signed-in user's client: row security limits every query to their own workspaces.
  const supabase = createServerSupabaseClient();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [bot, integrations, unread, leads, bookings, subscription] = await Promise.all([
    supabase.from("bot_configurations").select("services, business_hours").eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("integrations").select("provider").eq("workspace_id", workspaceId).eq("status", "connected"),
    supabase.from("inbox_threads").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).gt("unread_count", 0),
    supabase.from("contacts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).gte("created_at", weekAgo),
    supabase.from("crm_bookings").select("title, scheduled_at").eq("workspace_id", workspaceId).eq("status", "scheduled")
      .gte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(3),
    supabase.from("workspace_subscriptions").select("messages_used_this_period, monthly_message_limit").eq("workspace_id", workspaceId).maybeSingle(),
  ]);

  const failed = [bot, integrations, unread, leads, bookings, subscription].find((result) => result.error);
  if (failed?.error) throw new Error(failed.error.message);

  const channels = (integrations.data ?? []).map((row) => CHANNELS[row.provider]).filter(Boolean);
  return {
    channels: [...new Set(channels)],
    hasServices: Array.isArray(bot.data?.services) && bot.data.services.length > 0,
    hasHours: Boolean(bot.data?.business_hours?.trim()),
    waiting: unread.count ?? 0,
    newLeads: leads.count ?? 0,
    upcoming: (bookings.data ?? []).map((row) => ({ title: row.title, at: row.scheduled_at })),
    messagesUsed: subscription.data?.messages_used_this_period ?? 0,
    messageLimit: subscription.data?.monthly_message_limit ?? 0,
  };
}

export async function GET() {
  const auth = await requireApiWorkspaceContext("viewer");
  if (auth.error) return auth.error;
  try {
    const snapshot = await loadSnapshot(auth.context.workspace.id);
    return NextResponse.json({ success: true, question: nextQuestion(snapshot), steps: setupSteps(snapshot) });
  } catch (error) {
    console.error("GET /api/assistant error:", error);
    return NextResponse.json({ success: false, error: "J10 could not read your workspace." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireApiWorkspaceContext("viewer");
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => ({}));
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
  if (!question) return NextResponse.json({ success: false, error: "Ask a question first." }, { status: 400 });

  let timeZone = "UTC";
  try {
    timeZone = new Intl.DateTimeFormat("en-US", { timeZone: String(body.timeZone || "UTC") }).resolvedOptions().timeZone;
  } catch {
    // An unknown time zone falls back to UTC.
  }

  try {
    const known = answerFromRecords(question, await loadSnapshot(auth.context.workspace.id), timeZone);
    if (known) return NextResponse.json({ success: true, reply: known });

    // Only the question goes to Gemini, with contact details removed. No customer records.
    const key = process.env.GEMINI_API_KEY?.trim();
    const text = key && mayUseAi(auth.context.workspace.id) ? await callGeminiAPI(key, question, PRODUCT_GUIDE) : null;
    return NextResponse.json({
      success: true,
      reply: text
        ? { text }
        : { text: "I don't know that one. Try asking about unread messages, bookings, leads, setup or billing.", link: { label: "Ask a person", href: "/contact" } },
    });
  } catch (error) {
    console.error("POST /api/assistant error:", error);
    return NextResponse.json({ success: false, error: "J10 could not answer that just now." }, { status: 500 });
  }
}
