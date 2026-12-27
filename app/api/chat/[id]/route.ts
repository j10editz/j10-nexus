import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/auth";
import { ChatError, openChat, readChat, receiveChat } from "@/lib/web-chat/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PER_MINUTE = 15;
const recent = new Map<string, { count: number; until: number }>();
/** Per server instance: a first brake. The lasting limits are counted in the database. */
function tooFast(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  if (recent.size > 5000) for (const [key, entry] of recent) if (entry.until < now) recent.delete(key);
  const entry = recent.get(ip);
  if (!entry || entry.until < now) {
    recent.set(ip, { count: 1, until: now + 60_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > PER_MINUTE;
}

const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

function failed(error: unknown) {
  if (error instanceof ChatError) return reply({ success: false, error: error.message }, error.status);
  console.error("[Website chat]", error instanceof Error ? error.message : "unknown error");
  return reply({ success: false, error: "That did not go through. Try again." }, 500);
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const supabase = createAdminSupabaseClient();
    const chat = await openChat(supabase, (await params).id);
    if (!chat) return reply({ success: false, error: "This chat is closed." }, 404);
    const visitor = request.headers.get("x-j10-visitor");
    // The script on the business's website only asks whether the chat is open.
    if (!visitor) return NextResponse.json({ success: true }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
    return reply({ success: true, messages: await readChat(supabase, chat, visitor) });
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (tooFast(request)) return reply({ success: false, error: "Please wait a moment." }, 429);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string) : "");
  // A field people never see. Only a program fills it in.
  if (text("website")) return reply({ success: false, error: "That did not go through. Try again." }, 400);
  try {
    const supabase = createAdminSupabaseClient();
    const chat = await openChat(supabase, (await params).id);
    if (!chat) return reply({ success: false, error: "This chat is closed." }, 404);
    const visitor = request.headers.get("x-j10-visitor") ?? "";
    await receiveChat(supabase, chat, { visitor, key: text("key"), text: text("text"), name: text("name"), reach: text("reach"), quote: body.quote === true ? { service: text("service") } : undefined });
    return reply({ success: true, messages: await readChat(supabase, chat, visitor) });
  } catch (error) {
    return failed(error);
  }
}
