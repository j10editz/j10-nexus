import { NextResponse } from "next/server";
import { reportProblem } from "@/lib/health/problem-alert";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { isAuthorizedWorkerRequest } from "@/lib/workers/auth";
import { processWhatsAppAiJobsOnce } from "@/lib/whatsapp/ai-worker";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Validates worker invocation against WHATSAPP_WORKER_SECRET / TELEGRAM_WORKER_SECRET using constant-time comparison.
 * Strictly rejects missing tokens, incorrect tokens, and normal browser/workspace sessions.
 * Never falls back to SUPABASE_SERVICE_ROLE_KEY or unauthenticated calls.
 */
function verifyWorkerAuth(request: Request): Promise<boolean> {
  return isAuthorizedWorkerRequest(request, process.env.WHATSAPP_WORKER_SECRET, process.env.TELEGRAM_WORKER_SECRET);
}

async function handleWorkerExecution(request: Request) {
  try {
    if (!(await verifyWorkerAuth(request))) {
      return NextResponse.json(
        { error: "Unauthorized: Invalid or missing worker authentication token" },
        { status: 401 }
      );
    }

    // Atomically claim and process jobs from durable database outbox
    // Invariant: Do not trust caller-supplied workspace/thread/phone data!
    const supabase = createWebhookServiceClient();
    const result = await processWhatsAppAiJobsOnce(supabase, {
      limit: 3, // Maximum 3 claimed jobs per invocation
      leaseSeconds: 120, // 120-second crash recovery lease
    });

    return NextResponse.json({ ok: true, result });
  } catch (err) {
    console.error("[WhatsApp AI Worker Route] Execution error:", err);
    await reportProblem("WhatsApp reply worker", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

/**
 * GET: Supported for cron invokers and recovery schedulers.
 */
export async function GET(request: Request) {
  return handleWorkerExecution(request);
}

/**
 * POST: Standard authenticated worker trigger.
 */
export async function POST(request: Request) {
  return handleWorkerExecution(request);
}
