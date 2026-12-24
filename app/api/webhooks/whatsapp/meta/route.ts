import { NextResponse } from "next/server";
import { reportProblem } from "@/lib/health/problem-alert";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import { getIntegrationWebhookEndpointByConnection } from "@/lib/integrations/webhooks/database";
import {
  INTEGRATION_DATABASE_SELECT,
  type IntegrationDatabaseRow,
  mapIntegrationDatabaseRow,
} from "@/lib/integrations/database";
import {
  hmacSha256Hex,
  normalizeSignatureHex,
  safeStringEqual,
} from "@/lib/integrations/webhooks/crypto";
import { processWhatsAppPayload } from "@/lib/whatsapp/webhook-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Meta Webhook Challenge Verification (GET)
 * Validates Meta's webhook subscription request against the server verify token.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const expectedToken =
    process.env.META_WHATSAPP_VERIFY_TOKEN?.trim() ||
    process.env.META_VERIFY_TOKEN?.trim() ||
    "";

  if (
    mode === "subscribe" &&
    challenge &&
    token &&
    expectedToken &&
    safeStringEqual(token, expectedToken)
  ) {
    return new Response(challenge, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
      },
    });
  }

  return NextResponse.json(
    { success: false, error: "WhatsApp webhook verification failed." },
    { status: 403, headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * Canonical Multi-Tenant Meta WhatsApp Webhook Callback (POST)
 *
 * Security & Routing Invariants:
 * 1. Verifies X-Hub-Signature-256 with META_WHATSAPP_APP_SECRET BEFORE parsing or resolving tenants.
 * 2. Extracts metadata.phone_number_id from every change and routes each number separately.
 * 3. Resolves exactly one integration via canonical phone expression:
 *    COALESCE(external_account_id, public_configuration->>'phone_number_id').
 * 4. Strictly requires:
 *    - provider: 'whatsapp-business'
 *    - status: 'connected'
 *    - webhook_subscribed: true
 *    - active canonical webhook endpoint
 * 5. Rejects unknown, ambiguous, disconnected, degraded, or cross-workspace bindings.
 * 6. Never trusts workspace ID from request.
 * 7. Never logs message bodies, full phone numbers, tokens, signatures, or secrets.
 * 8. Reuses durable Inbox -> CRM -> AI queue pipeline.
 */
export async function POST(request: Request) {
  try {
    // 1. Read raw body text before parsing
    const rawBody = await request.text();

    // 2. Server-side Meta App Secret
    const appSecret =
      process.env.META_WHATSAPP_APP_SECRET?.trim() ||
      process.env.META_APP_SECRET?.trim() ||
      "";

    if (!appSecret) {
      console.error("[WhatsApp Meta Webhook] Meta App Secret is not configured.");
      return NextResponse.json(
        {
          success: false,
          error: "WhatsApp webhook verification is not configured.",
          code: "WEBHOOK_SIGNATURE_SECRET_MISSING",
        },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    // 3. Cryptographic Signature Validation BEFORE trusting or parsing tenant identifiers
    const receivedSignature = normalizeSignatureHex(
      request.headers.get("x-hub-signature-256")
    );
    const expectedSignature = hmacSha256Hex(appSecret, rawBody);

    if (
      !receivedSignature ||
      !safeStringEqual(receivedSignature, expectedSignature)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "WhatsApp webhook signature is invalid.",
          code: "WEBHOOK_SIGNATURE_INVALID",
        },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    // 4. Parse JSON payload
    let payload: Record<string, any>;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: "Webhook payload contains invalid JSON.",
          code: "WEBHOOK_PAYLOAD_JSON_INVALID",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    // 5. Group changes by metadata.phone_number_id: one delivery can carry several businesses.
    const changesByPhone = new Map<string, unknown[]>();
    for (const entry of Array.isArray(payload.entry) ? payload.entry : []) {
      for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
        const rawPhoneId = change?.value?.metadata?.phone_number_id;
        const phoneNumberId = typeof rawPhoneId === "string" ? rawPhoneId.trim() : "";
        if (!phoneNumberId) continue;
        changesByPhone.set(phoneNumberId, [...(changesByPhone.get(phoneNumberId) ?? []), change]);
      }
    }

    if (changesByPhone.size === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Missing phone number identifier in webhook payload.",
          code: "PHONE_NUMBER_ID_MISSING",
        },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const supabase = createWebhookServiceClient();
    const responses: Response[] = [];
    let failure: unknown;
    for (const [phoneNumberId, changes] of changesByPhone) {
      try {
        responses.push(
          await routePhoneNumber(supabase, phoneNumberId, { ...payload, entry: [{ changes }] }, request.url)
        );
      } catch (error) {
        failure ??= error;
      }
    }
    // Any server-side failure makes Meta send the delivery again; saved messages are recognised.
    if (failure) throw failure;
    if (responses.length === 1) return responses[0];
    const failed = responses.find((response) => response.status >= 500);
    if (failed) return failed;
    if (!responses.some((response) => response.ok)) return responses[0];
    return NextResponse.json({ success: true, accepted: true, event: "multiple_numbers" }, { status: 200 });
  } catch (err: any) {
    console.error("[WhatsApp Meta Webhook] unhandled_error stage: route_dispatch code:", err?.code || "UNHANDLED_ERROR");
    await reportProblem("WhatsApp webhook", err);
    return NextResponse.json(
      {
        success: false,
        error: "J10 NEXUS could not route this WhatsApp webhook.",
        code: "WHATSAPP_WEBHOOK_ROUTING_FAILED",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

/** Finds the one business that owns this number and saves its part of the delivery. */
async function routePhoneNumber(
  supabase: ReturnType<typeof createWebhookServiceClient>,
  phoneNumberId: string,
  payload: Record<string, unknown>,
  requestUrl: string
): Promise<Response> {
  // 6. Resolve integration through canonical connected phone identifier:
  // COALESCE(external_account_id, public_configuration->>'phone_number_id')
  // Invariants:
  // 1. Query only provider = 'whatsapp-business'
  // 2. Query only status = 'connected'
  // 3. First match external_account_id = phoneNumberId
  // 4. Legacy JSON matching is allowed ONLY when external_account_id IS NULL
  // 5. Deduplicate by integration ID
  // 6. Require exactly one connected canonical match
  // 7. Zero matches returns safe 404
  // 8. More than one connected canonical match returns safe 409
  const { data: rows1, error: err1 } = await supabase
    .from("integrations")
    .select(INTEGRATION_DATABASE_SELECT)
    .eq("provider", "whatsapp-business")
    .eq("status", "connected")
    .eq("external_account_id", phoneNumberId);

  const { data: rows2, error: err2 } = await supabase
    .from("integrations")
    .select(INTEGRATION_DATABASE_SELECT)
    .eq("provider", "whatsapp-business")
    .eq("status", "connected")
    .is("external_account_id", null)
    .eq("public_configuration->>phone_number_id", phoneNumberId);

  if (err1 || err2) {
    console.error("[WhatsApp Meta Webhook] db_error stage: resolve_phone code: DB_ERROR");
    return NextResponse.json(
      { success: false, error: "Database error resolving WhatsApp integration.", code: "DB_ERROR" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const combinedMap = new Map<string, IntegrationDatabaseRow>();
  for (const r of (rows1 || [])) {
    if (r.status === "connected" && r.provider === "whatsapp-business") {
      combinedMap.set(r.id, r);
    }
  }
  for (const r of (rows2 || [])) {
    if (
      r.status === "connected" &&
      r.provider === "whatsapp-business" &&
      (r.external_account_id === null || r.external_account_id === undefined)
    ) {
      combinedMap.set(r.id, r);
    }
  }
  const matchingRows = Array.from(combinedMap.values());

  if (matchingRows.length === 0) {
    return NextResponse.json(
      {
        success: false,
        error: "WhatsApp phone number is not registered to any active connected integration.",
        code: "WHATSAPP_INTEGRATION_NOT_FOUND",
      },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (matchingRows.length > 1) {
    console.error("[WhatsApp Meta Webhook] ambiguous_binding stage: resolve_tenant code: WHATSAPP_BINDING_AMBIGUOUS");
    return NextResponse.json(
      {
        success: false,
        error: "Ambiguous WhatsApp phone number binding across multiple connected integrations.",
        code: "WHATSAPP_BINDING_AMBIGUOUS",
      },
      { status: 409, headers: { "Cache-Control": "no-store" } }
    );
  }

  const row = matchingRows[0];
  const connection = mapIntegrationDatabaseRow(row as IntegrationDatabaseRow);

  if (!connection || !connection.workspaceId) {
    return NextResponse.json(
      { success: false, error: "Invalid WhatsApp integration binding.", code: "WHATSAPP_INTEGRATION_INVALID" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Require webhook_subscribed = true
  const pubConfig = (connection.publicConfiguration || {}) as Record<string, any>;
  if (pubConfig.webhook_subscribed !== true) {
    return NextResponse.json(
      {
        success: false,
        error: "WhatsApp integration webhook is not subscribed.",
        code: "WHATSAPP_WEBHOOK_NOT_SUBSCRIBED",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Require active canonical webhook endpoint
  const endpoint = await getIntegrationWebhookEndpointByConnection(
    supabase,
    connection.workspaceId,
    connection.id
  );

  if (!endpoint || endpoint.status !== "active") {
    return NextResponse.json(
      {
        success: false,
        error: "Active webhook endpoint not found for this WhatsApp integration.",
        code: "WHATSAPP_ENDPOINT_INACTIVE",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  // 7. Reuse existing durable Inbox -> CRM -> AI job queue pipeline
  return await processWhatsAppPayload({
    supabase,
    connection,
    endpoint,
    payload,
    requestUrl,
  });
}
