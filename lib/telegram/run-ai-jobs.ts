import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { processTelegramAiJobsOnce } from "@/lib/telegram/ai-worker";

/** Answers queued messages right after Telegram gets its 200. Unfinished jobs stay in the queue. */
export function runTelegramAiJobsAfterResponse(supabase: SupabaseClient) {
  try {
    after(async () => {
      try {
        await processTelegramAiJobsOnce(supabase);
      } catch (error) {
        console.error("[Telegram] Reply processing failed:", error instanceof Error ? error.message : "unknown error");
      }
    });
  } catch {
    console.warn("[Telegram] Reply processing could not be scheduled; the job stays queued.");
  }
}
