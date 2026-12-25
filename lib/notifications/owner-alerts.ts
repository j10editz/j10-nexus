import type { SupabaseClient } from "@supabase/supabase-js";
import { reportProblem } from "@/lib/health/problem-alert";
import { telegramOwners } from "./owner-telegram";

export interface OwnerAlert {
  workspaceId: string;
  title: string;
  /** Goes to the dashboard, email and Telegram, so never put customer details here. */
  message: string;
  type: "handoff" | "billing" | "ai" | "booking" | "estimate" | "review" | "digest";
  href?: string;
  needsAttention?: boolean;
  /** The same alert is sent once per window. */
  dedupeKey?: string;
  dedupeHours?: number;
}

/**
 * Alerts the workspace's owners and admins. Returns true only when an alert is
 * really waiting for at least one of them, so callers can tell customers the truth.
 */
export async function alertWorkspaceOwners(supabase: SupabaseClient, alert: OwnerAlert): Promise<boolean> {
  // A bot that cannot answer is our problem too, not only the business's.
  if (alert.type === "ai") await reportProblem("Bot reply", alert.title);
  try {
    if (alert.dedupeKey) {
      const since = new Date(Date.now() - (alert.dedupeHours ?? 24) * 3_600_000).toISOString();
      const { data: recent } = await supabase
        .from("notifications")
        .select("id")
        .eq("workspace_id", alert.workspaceId)
        .eq("metadata->>dedupe_key", alert.dedupeKey)
        .gte("created_at", since)
        .limit(1);
      if (recent?.length) return true;
    }

    const { data: members } = await supabase
      .from("workspace_memberships")
      .select("user_id")
      .eq("workspace_id", alert.workspaceId)
      .eq("status", "active")
      .in("role", ["owner", "admin"]);
    const userIds = [...new Set((members ?? []).map((member) => member.user_id as string))];
    if (userIds.length === 0) return false;

    const { error } = await supabase.from("notifications").insert(
      userIds.map((userId) => ({
        workspace_id: alert.workspaceId,
        user_id: userId,
        title: alert.title,
        message: alert.message,
        type: alert.type,
        metadata: {
          href: alert.href ?? "/dashboard/inbox",
          needs_attention: alert.needsAttention ?? true,
          dedupe_key: alert.dedupeKey ?? null,
        },
      })),
    );
    if (error) {
      console.error("Owner alert could not be saved:", error.message);
      return false;
    }
    const link = new URL(alert.href ?? "/dashboard/inbox", process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://j10-nexus.vercel.app").toString();
    await Promise.all([
      emailOwners(supabase, userIds, alert, link),
      telegramOwners(supabase, userIds, { workspaceId: alert.workspaceId, title: alert.title, message: alert.message, link, quiet: alert.needsAttention === false }),
    ]);
    return true;
  } catch (error) {
    console.error("Owner alert failed:", error instanceof Error ? error.message : "unknown error");
    return false;
  }
}

/** Service email about the owner's own workspace. Never used for marketing. */
async function emailOwners(supabase: SupabaseClient, userIds: string[], alert: OwnerAlert, link: string) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) return;
  await Promise.allSettled(
    userIds.map(async (userId) => {
      const { data } = await supabase.auth.admin.getUserById(userId);
      if (!data.user?.email) return;
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [data.user.email],
          subject: alert.title,
          text: `${alert.message}\n\nOpen J10 NEXUS: ${link}\n\nThis is a service message about your J10 NEXUS workspace.`,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) console.error("Owner alert email was rejected: HTTP", response.status);
    }),
  );
}
