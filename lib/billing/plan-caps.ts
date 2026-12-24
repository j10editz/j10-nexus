import type { SupabaseClient } from "@supabase/supabase-js";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { BillingRequiredError, type WorkspaceSubscription } from "./entitlements";
import { CONVERSATIONS_PER_MONTH, SMS_SEGMENTS_PER_MONTH } from "./offer-prices";

export interface PlanUsage {
  conversations: number;
  smsSegments: number;
  /** This customer already counts today, so another reply costs nothing more. */
  threadCounted: boolean;
}

/** Only the server may count, after the caller has checked who is asking. */
function counter(supabase: SupabaseClient) {
  try {
    return createWebhookServiceClient();
  } catch {
    return supabase;
  }
}

/** Null when it cannot be counted. A counting problem must not silence a paying customer's bot. */
export async function planUsage(supabase: SupabaseClient, workspaceId: string, threadId?: string): Promise<PlanUsage | null> {
  try {
    const { data, error } = await counter(supabase).rpc("workspace_plan_usage", { p_workspace_id: workspaceId, p_thread_id: threadId ?? null });
    if (error || !data) throw new Error(error?.message ?? "no answer");
    return { conversations: Number(data.conversations) || 0, smsSegments: Number(data.sms_segments) || 0, threadCounted: data.thread_counted === true };
  } catch (error) {
    console.error("Plan usage could not be counted:", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

/** Stops automated messages at the plan's limits. Replies typed by a person are never stopped here. */
export async function assertPlanCaps(supabase: SupabaseClient, sub: WorkspaceSubscription | null, message: { workspaceId: string; threadId?: string; sms: boolean; conversation: boolean }) {
  if (sub?.planId !== "growth") return;
  const usage = await planUsage(supabase, message.workspaceId, message.threadId);
  if (!usage) return;
  const reached =
    message.conversation && !usage.threadCounted && usage.conversations >= CONVERSATIONS_PER_MONTH ? `${CONVERSATIONS_PER_MONTH} AI conversations`
    : message.sms && usage.smsSegments >= SMS_SEGMENTS_PER_MONTH ? `${SMS_SEGMENTS_PER_MONTH} text segments`
    : "";
  if (reached) {
    throw new BillingRequiredError(`Your plan's ${reached} for this period are used. You can still reply yourself from the inbox.`, "USAGE_LIMIT_REACHED", sub);
  }
}
