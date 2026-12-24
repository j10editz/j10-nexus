import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { processTelegramAiJobsOnce } from "@/lib/telegram/ai-worker";

/** Answers queued messages right after Telegram gets its 200, without waiting for slower automations. Unfinished jobs stay in the queue. */
export function runTelegramAiJobsAfterResponse(supabase: SupabaseClient, automations: Array<() => Promise<unknown>> = []) {
  try {
    after(() =>
      Promise.all([
        processTelegramAiJobsOnce(supabase).catch((error) =>
          console.error("[Telegram] Reply processing failed:", error instanceof Error ? error.message : "unknown error"),
        ),
        ...automations.map((task) =>
          task().catch((error) => console.error("[Telegram] Automation failed:", error instanceof Error ? error.message : "unknown error")),
        ),
      ]),
    );
  } catch {
    console.warn("[Telegram] Reply processing could not be scheduled; the job stays queued.");
  }
}
