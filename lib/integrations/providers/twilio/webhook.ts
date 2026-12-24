import "server-only";

import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getIntegrationCredentials } from "@/lib/integrations/credentials";
import { safeStringEqual } from "@/lib/integrations/webhooks/crypto";

export type TwilioOwner = { id: string; workspace_id: string };

/** Twilio signs the public URL followed by every form field, sorted by name. */
function twilioSignature(authToken: string, url: string, params: Record<string, string>) {
  const data = Object.keys(params).sort().reduce((acc, key) => acc + key + params[key], url);
  return createHmac("sha1", authToken).update(data).digest("base64");
}

/** Finds the one business that owns the called number and whose auth token signed the request. */
export async function resolveTwilioOwner(
  supabase: SupabaseClient,
  request: Request,
  params: Record<string, string>,
): Promise<{ owner: TwilioOwner } | { error: string; status: number }> {
  const signature = request.headers.get("x-twilio-signature");
  if (!signature) return { error: "Invalid Twilio signature.", status: 403 };
  const toPhone = params.To?.trim() ?? "";
  if (!/^\+?\d{3,15}$/.test(toPhone)) return { error: "Unknown recipient number.", status: 404 };

  const { data: matches, error } = await supabase
    .from("integrations")
    .select("id, workspace_id")
    .eq("provider", "twilio")
    .eq("status", "connected")
    .or(`external_account_id.eq.${toPhone},public_configuration->>phone_number.eq.${toPhone}`);
  if (error) throw error;
  if (!matches?.length) return { error: "Unknown recipient number.", status: 404 };

  const { pathname, search, origin } = new URL(request.url);
  const url = new URL(pathname + search, process.env.J10_APP_URL?.trim() || origin).toString();
  const owners: TwilioOwner[] = [];
  for (const match of matches) {
    try {
      const credentials = await getIntegrationCredentials(supabase, match.workspace_id, match.id);
      const authToken = credentials?.values.auth_token;
      if (authToken && safeStringEqual(signature, twilioSignature(authToken, url, params))) owners.push(match);
    } catch {
      // Another business's broken connection must not block the real owner.
      console.error("[Twilio] Saved keys could not be read for connection", match.id);
    }
  }

  if (!owners.length) return { error: "Invalid Twilio signature.", status: 403 };
  if (owners.length > 1) return { error: "Recipient number is linked to more than one connection.", status: 409 };
  return { owner: owners[0] };
}
