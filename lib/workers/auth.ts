import crypto from "node:crypto";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";

/** Constant-time bearer check. Refuses everything when no secret is configured. */
export function isAuthorizedWorker(request: Request, ...secrets: Array<string | undefined>): boolean {
  const expected = secrets.map((secret) => secret?.trim()).find(Boolean);
  const header = request.headers.get("authorization");
  if (!expected || !header?.startsWith("Bearer ")) return false;

  const received = Buffer.from(header.slice(7).trim());
  const wanted = Buffer.from(expected);
  return received.length === wanted.length && crypto.timingSafeEqual(received, wanted);
}

/** Accepts a configured secret, or the token the database generated for its own cron jobs. */
export async function isAuthorizedWorkerRequest(
  request: Request,
  ...secrets: Array<string | undefined>
): Promise<boolean> {
  if (isAuthorizedWorker(request, ...secrets)) return true;
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return false;
  try {
    const { data, error } = await createWebhookServiceClient().rpc("verify_worker_token", {
      p_token: header.slice(7).trim(),
    });
    return !error && data === true;
  } catch {
    return false;
  }
}
