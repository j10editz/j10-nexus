import crypto from "node:crypto";

/** Constant-time bearer check. Refuses everything when no secret is configured. */
export function isAuthorizedWorker(request: Request, ...secrets: Array<string | undefined>): boolean {
  const expected = secrets.map((secret) => secret?.trim()).find(Boolean);
  const header = request.headers.get("authorization");
  if (!expected || !header?.startsWith("Bearer ")) return false;

  const received = Buffer.from(header.slice(7).trim());
  const wanted = Buffer.from(expected);
  return received.length === wanted.length && crypto.timingSafeEqual(received, wanted);
}
