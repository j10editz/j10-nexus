import type { SupabaseClient } from "@supabase/supabase-js";

const STOP = /^\/?(stop|stop ?all|unsubscribe|baja|parar|arr[eê]t)\s*[.!]?$/i;
/** Carriers also treat these as STOP, but only on text messages. */
const SMS_STOP = /^(cancel|end|quit|revoke|opt ?out)\s*[.!]?$/i;
const START = /^(\/start(\s.*)?|start|unstop)\s*[.!]?$/i;

export function optOutRequest(text: string, channel?: "sms"): "stop" | "start" | null {
  const message = text.trim();
  if (STOP.test(message) || (channel === "sms" && SMS_STOP.test(message))) return "stop";
  return START.test(message) ? "start" : null;
}

/**
 * Remembers the customer's choice on the conversation. Opting back in also wakes a
 * paused bot, so START is never met with silence. Throws so a failed save is retried.
 */
export async function setThreadOptOut(
  supabase: SupabaseClient,
  workspaceId: string,
  threadId: string,
  optedOut: boolean,
) {
  const { data: thread, error } = await supabase
    .from("inbox_threads")
    .select("metadata")
    .eq("id", threadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) throw new Error("J10 could not read this conversation to save the opt-out choice.");
  const { error: saveError } = await supabase
    .from("inbox_threads")
    .update({
      metadata: {
        ...(thread?.metadata || {}),
        optedOut,
        optOutChangedAt: new Date().toISOString(),
        ...(optedOut ? {} : { aiBotEnabled: true, humanHandoff: false }),
      },
    })
    .eq("id", threadId)
    .eq("workspace_id", workspaceId);
  if (saveError) throw new Error("J10 could not save the opt-out choice.");
}

export const optOutConfirmation = (businessName: string) =>
  `You will not get automated messages from ${businessName} any more. Send START to turn them back on.`;
