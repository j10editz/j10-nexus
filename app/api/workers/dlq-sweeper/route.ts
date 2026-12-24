import { NextResponse } from "next/server";
import { reportProblem } from "@/lib/health/problem-alert";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { isAuthorizedWorkerRequest } from "@/lib/workers/auth";
import { sweepDeadLetterQueueOnce } from "@/lib/integrations/dlq-sweeper";
import { rotateStoredSecrets } from "@/lib/security/rotate-secrets";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Validates worker invocation against CRON_SECRET / DLQ_WORKER_SECRET / WHATSAPP_WORKER_SECRET using constant-time comparison.
 */
function verifyWorkerAuth(request: Request): Promise<boolean> {
  return isAuthorizedWorkerRequest(
    request,
    process.env.CRON_SECRET,
    process.env.DLQ_WORKER_SECRET,
    process.env.WHATSAPP_WORKER_SECRET,
    process.env.TELEGRAM_WORKER_SECRET,
  );
}

export async function POST(request: Request) {
  try {
    if (!(await verifyWorkerAuth(request))) {
      return NextResponse.json(
        { error: "Unauthorized: Invalid or missing worker authentication token" },
        { status: 401 }
      );
    }

    const supabase = createWebhookServiceClient();
    const result = await sweepDeadLetterQueueOnce(supabase, { limit: 10 });
    // Only does work while a leaked encryption key is being replaced.
    const keyRotation = await rotateStoredSecrets(supabase);

    return NextResponse.json({ ok: true, result, keyRotation });
  } catch (err) {
    console.error("[DLQ Sweeper Worker Route] Error:", err);
    await reportProblem("Failed-message worker", err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  return POST(request);
}
