import { telegramMessageKey } from "@/lib/telegram/message-key";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { InboxChannel, InboxMessage } from "@/types/inbox";
import { getIntegrationCredentials } from "@/lib/integrations/credentials";
import { createWebhookServiceClient } from "@/lib/integrations/webhooks/service-client";
import {
  whatsappTransportHeaders,
  whatsappTransportMessageEndpoint,
  type WhatsAppTransportId,
} from "@/lib/integrations/providers/whatsapp/transport";
import { verifyReplyCollisionGuard } from "./collision";
import { recordFirstResponseDelivered } from "./sla";
import { assertPlanCaps } from "@/lib/billing/plan-caps";
import {
  getWorkspaceSubscription,
  reserveWorkspaceQuota,
  releaseWorkspaceQuota,
  BillingRequiredError,
  type BillableMetricName,
} from "@/lib/billing/entitlements";

export interface OutboundDispatchInput {
  workspaceId: string;
  threadId: string;
  channel: InboxChannel;
  recipient: string;
  body: string;
  senderName?: string;
  senderUserId?: string;
  metadata?: Record<string, any>;
  forceLockOverride?: boolean;
}

export interface OutboundDispatchResult {
  success: boolean;
  messageId: string;
  provider: string;
  externalMessageId: string;
  deliveryStatus: ChannelDeliveryState;
  channel: InboxChannel;
  error?: string;
}

/**
 * Dispatches message to channel-specific provider adapter
 */
const GRAPH_API_VERSION = process.env.META_WHATSAPP_GRAPH_API_VERSION?.trim() || "v26.0";

export type ChannelDeliveryState = "queued" | "sent" | "delivered" | "failed" | "unavailable";

export interface ChannelProviderCredentials {
  resendApiKey?: string;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFromPhone?: string;
  whatsappAccessToken?: string;
  whatsappPhoneNumberId?: string;
  whatsappTransport?: WhatsAppTransportId;
  whatsappSandbox?: boolean;
  whatsappGraphVersion?: string;
  metaGraphAccessToken?: string;
  telegramBotToken?: string;
}

export interface SendChannelMessageParams {
  channel: InboxChannel;
  recipient: string;
  body: string;
  metadata?: Record<string, any>;
  credentials?: ChannelProviderCredentials;
}

export interface SendChannelMessageResult {
  provider: string;
  externalId?: string;
  status: ChannelDeliveryState;
  error?: string;
}

export const SUPPORTED_CHANNEL_METRICS: Record<string, BillableMetricName> = {
  whatsapp: "whatsapp_outbound",
  whatsapp_group: "whatsapp_group_outbound",
  sms: "sms_outbound",
  email: "email_outbound",
  instagram: "instagram_outbound",
  messenger: "messenger_outbound",
  webchat: "webchat_outbound",
  website: "website_outbound",
  crm: "crm_outbound",
  telegram: "omnichannel_outbound",
};

export function resolveChannelBillableMetric(channel: string): BillableMetricName {
  const metric = SUPPORTED_CHANNEL_METRICS[channel.toLowerCase()];
  if (!metric) {
    throw new Error(`Unsupported or unrecognized channel metric for channel: '${channel}'. Pre-reservation halted before provider call.`);
  }
  return metric;
}

function platformCredentials(): ChannelProviderCredentials {
  return {
    resendApiKey: process.env.RESEND_API_KEY,
    twilioAccountSid: process.env.TWILIO_ACCOUNT_SID,
    twilioAuthToken: process.env.TWILIO_AUTH_TOKEN,
    twilioFromPhone: process.env.TWILIO_FROM_PHONE,
    whatsappAccessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    whatsappPhoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    metaGraphAccessToken: process.env.META_PAGE_ACCESS_TOKEN,
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN,
  };
}

/**
 * Dispatches message to channel-specific provider adapter using genuine credentials.
 * If credentials are missing or channel is unsupported, honestly returns 'unavailable' instead of pretending success.
 */
export async function sendChannelProviderMessage(
  params: SendChannelMessageParams
): Promise<SendChannelMessageResult> {
  const creds = params.credentials ?? platformCredentials();

  switch (params.channel) {
    case "email": {
      const apiKey = creds.resendApiKey;
      if (!apiKey) {
        return {
          provider: "resend",
          status: "unavailable",
          error: "Email channel unconfigured: missing Resend API key.",
        };
      }
      const from = params.metadata?.from || process.env.RESEND_FROM_EMAIL?.trim();
      if (!from) {
        return {
          provider: "resend",
          status: "unavailable",
          error: "Email channel unconfigured: no verified sender address.",
        };
      }
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from,
            to: [params.recipient],
            subject: params.metadata?.subject || "New Message from J10 NEXUS",
            text: params.body,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.id) {
          return {
            provider: "resend",
            status: "failed",
            error: data?.message || res.statusText || "Resend email dispatch failed",
          };
        }
        return {
          provider: "resend",
          externalId: data.id,
          status: "sent",
        };
      } catch (err) {
        return {
          provider: "resend",
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    case "sms": {
      const accountSid = creds.twilioAccountSid;
      const authToken = creds.twilioAuthToken;
      const fromPhone = creds.twilioFromPhone;
      if (!accountSid || !authToken || !fromPhone) {
        return {
          provider: "twilio",
          status: "unavailable",
          error: "SMS channel unconfigured: missing Twilio Account SID, Auth Token, or phone number.",
        };
      }
      try {
        const form = new URLSearchParams({
          To: params.recipient,
          From: fromPhone,
          Body: params.body,
        });
        const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
          {
            method: "POST",
            headers: {
              Authorization: `Basic ${auth}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: form.toString(),
            signal: AbortSignal.timeout(8000),
          }
        );
        const data = await res.json();
        if (!res.ok || !data?.sid) {
          return {
            provider: "twilio",
            status: "failed",
            error: data?.message || res.statusText || "Twilio SMS dispatch failed",
          };
        }
        return {
          provider: "twilio",
          externalId: data.sid,
          status: data.status === "queued" ? "queued" : "sent",
        };
      } catch (err) {
        return {
          provider: "twilio",
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    case "whatsapp":
    case "whatsapp_group": {
      const provider =
        params.channel === "whatsapp_group" ? "whatsapp_cloud_group" : "whatsapp_cloud";
      const token = creds.whatsappAccessToken;
      const phoneId = creds.whatsappPhoneNumberId;
      const transport = creds.whatsappTransport ?? "meta_cloud";
      if (!token || (transport === "meta_cloud" && !phoneId)) {
        return {
          provider,
          status: "unavailable",
          error: "WhatsApp Cloud API unconfigured: missing access token or phone number ID.",
        };
      }
      try {
        const res = await fetch(whatsappTransportMessageEndpoint({
          transport,
          mode: creds.whatsappSandbox ? "sandbox" : "live",
          phoneNumberId: phoneId ?? "",
          graphApiVersion: creds.whatsappGraphVersion || GRAPH_API_VERSION,
        }), {
          method: "POST",
          headers: {
            ...whatsappTransportHeaders({ transport, credential: token }),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: params.recipient.replace(/\D/g, "") || params.recipient,
            type: "text",
            text: { body: params.body },
          }),
        });
        const data = await res.json();
        const msgId = data?.messages?.[0]?.id;
        if (!res.ok || !msgId) {
          return {
            provider,
            status: "failed",
            error: data?.error?.message || res.statusText || "WhatsApp message dispatch failed",
          };
        }
        return {
          provider,
          externalId: msgId,
          status: "sent",
        };
      } catch (err) {
        return {
          provider,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    case "instagram":
    case "messenger": {
      const provider =
        params.channel === "instagram" ? "meta_graph_instagram" : "meta_graph_messenger";
      const token = creds.metaGraphAccessToken;
      if (!token) {
        return {
          provider,
          status: "unavailable",
          error: `Meta Graph API unconfigured for ${params.channel}: missing page access token.`,
        };
      }
      try {
        const res = await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/me/messages`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recipient: { id: params.recipient },
            message: { text: params.body },
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.message_id) {
          return {
            provider,
            status: "failed",
            error: data?.error?.message || res.statusText || `${params.channel} dispatch failed`,
          };
        }
        return {
          provider,
          externalId: data.message_id,
          status: "sent",
        };
      } catch (err) {
        return {
          provider,
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    case "webchat": {
      // Saving it is the delivery: the visitor's chat window reads its own conversation.
      const timestamp = Date.now();
      return {
        provider: "internal_websocket",
        externalId: `wc_${timestamp}_${Math.random().toString(36).slice(2, 8)}`,
        status: "delivered",
      };
    }

    case "telegram": {
      const token = creds.telegramBotToken;
      if (!token) {
        return {
          provider: "telegram",
          status: "unavailable",
          error: "Telegram channel unconfigured: missing Telegram bot token.",
        };
      }
      try {
        const bodyPayload: Record<string, any> = {
          chat_id: params.recipient,
          text: params.body,
        };
        if (params.metadata?.business_connection_id) {
          bodyPayload.business_connection_id = params.metadata.business_connection_id;
        }

        const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(bodyPayload),
        });
        const data = await res.json();
        if (!res.ok || !data?.ok || !data?.result?.message_id) {
          return {
            provider: "telegram",
            status: "failed",
            error: data?.description || res.statusText || "Telegram message dispatch failed",
          };
        }
        return {
          provider: "telegram",
          externalId: String(data.result.message_id),
          status: "sent",
        };
      } catch (err) {
        return {
          provider: "telegram",
          status: "failed",
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    case "website":
    case "crm": {
      const timestamp = Date.now();
      return {
        provider: "j10_internal",
        externalId: `j10_desk_${timestamp}`,
        status: "delivered",
      };
    }

    default: {
      return {
        provider: "unsupported",
        status: "unavailable",
        error: `Channel '${params.channel}' is not supported.`,
      };
    }
  }
}

const CHANNEL_PROVIDERS: Partial<Record<InboxChannel, string[]>> = {
  email: ["resend"],
  sms: ["twilio", "sms"],
  whatsapp: ["whatsapp", "whatsapp-business", "whatsapp_cloud"],
  whatsapp_group: ["whatsapp", "whatsapp-business", "whatsapp_cloud"],
  instagram: ["instagram", "instagram-business", "meta"],
  messenger: ["messenger", "meta"],
  telegram: ["telegram"],
};

/** Staff may not read keys or refund usage, so the server does it after the workspace check. */
export function credentialReader(supabase: SupabaseClient): SupabaseClient {
  try {
    return createWebhookServiceClient();
  } catch {
    return supabase;
  }
}

async function readStoredKeys(
  supabase: SupabaseClient,
  workspaceId: string,
  integration: { id?: string; credential_reference?: string | null },
): Promise<Record<string, string | undefined>> {
  if (!integration.id || !integration.credential_reference) return {};
  try {
    const stored = await getIntegrationCredentials(
      credentialReader(supabase),
      workspaceId,
      integration.id,
    );
    return stored?.values ?? {};
  } catch (error) {
    console.error("Channel credentials could not be read:", error instanceof Error ? error.message : "unknown error");
    return {};
  }
}

/**
 * Resolves channel provider credentials server-side from the authenticated workspace's integrations.
 * If workspace-specific credentials are missing, inspects shared platform environment keys with explicit tenant accounting.
 */
export async function resolveWorkspaceChannelCredentials(
  supabase: SupabaseClient,
  workspaceId: string,
  channel: InboxChannel
): Promise<{ credentials: ChannelProviderCredentials; isSharedPlatform: boolean }> {
  const { data: integrations, error } = await supabase
    .from("integrations")
    .select("id, provider, public_configuration, credential_reference, status, metadata")
    .eq("workspace_id", workspaceId)
    .eq("status", "connected");
  // Without this, a database hiccup would send from the platform's own account.
  if (error) throw new Error("J10 could not load this business's channel connections.");

  const creds: ChannelProviderCredentials = {};
  let isSharedPlatform = true;

  for (const integ of integrations ?? []) {
    const p = (integ.provider || "").toLowerCase();
    if (!CHANNEL_PROVIDERS[channel]?.includes(p)) continue;

    // The business connected its own account, so never borrow the platform's,
    // even when its saved keys cannot be read.
    isSharedPlatform = false;

    if (p === "telegram") {
      const { resolveTelegramBotToken } = await import("@/lib/telegram/bot-token");
      const botToken = await resolveTelegramBotToken(credentialReader(supabase), workspaceId);
      if (botToken) creds.telegramBotToken = botToken;
      continue;
    }

    const cfg = {
      ...(integ.metadata || {}),
      ...(integ.public_configuration || {}),
    } as Record<string, any>;
    const vault = await readStoredKeys(supabase, workspaceId, integ);

    if (channel === "email") {
      creds.resendApiKey = vault.api_key || cfg.resendApiKey || cfg.apiKey;
    } else if (channel === "sms") {
      creds.twilioAccountSid = vault.account_sid || cfg.twilioAccountSid;
      creds.twilioAuthToken = vault.auth_token || cfg.twilioAuthToken;
      creds.twilioFromPhone = vault.phone_number || cfg.twilioFromPhone;
    } else if (channel === "whatsapp" || channel === "whatsapp_group") {
      creds.whatsappTransport = cfg.transport === "360dialog" ? "360dialog" : "meta_cloud";
      creds.whatsappSandbox = cfg.sandbox === true;
      creds.whatsappAccessToken =
        (creds.whatsappTransport === "360dialog" ? vault.api_key : vault.access_token) ||
        cfg.whatsappAccessToken;
      creds.whatsappPhoneNumberId = cfg.phone_number_id
        ? String(cfg.phone_number_id)
        : cfg.whatsappPhoneNumberId;
      creds.whatsappGraphVersion = cfg.graph_api_version;
    } else {
      creds.metaGraphAccessToken =
        vault.page_access_token || vault.access_token || cfg.metaGraphAccessToken || cfg.pageAccessToken;
    }
  }

  if (isSharedPlatform) Object.assign(creds, platformCredentials());

  return { credentials: creds, isSharedPlatform };
}

/**
 * Central Omnichannel Dispatch Orchestrator
 */
export async function dispatchOmnichannelMessage(
  supabase: SupabaseClient,
  input: OutboundDispatchInput,
): Promise<OutboundDispatchResult> {
  // 1. Fetch thread and inspect collision lock
  const { data: thread, error: threadErr } = await supabase
    .from("inbox_threads")
    .select("id, locked_by_user_id, lock_expires_at, metadata, channel, contact_id")
    .eq("id", input.threadId)
    .eq("workspace_id", input.workspaceId)
    .single();

  if (threadErr || !thread) {
    return {
      success: false,
      messageId: "",
      provider: "none",
      externalMessageId: "",
      deliveryStatus: "failed",
      channel: input.channel,
      error: "Thread not found or permission denied.",
    };
  }

  // 2. Enforce Collision Guard
  if (input.senderUserId) {
    const collisionCheck = verifyReplyCollisionGuard({
      currentLock: {
        lockedByUserId: thread.locked_by_user_id,
        lockedByUserName: thread.metadata?.lockedByUserName,
        lockExpiresAt: thread.lock_expires_at,
      },
      currentUserId: input.senderUserId,
      forceOverride: input.forceLockOverride,
    });

    if (!collisionCheck.allowed) {
      return {
        success: false,
        messageId: "",
        provider: "none",
        externalMessageId: "",
        deliveryStatus: "failed",
        channel: input.channel,
        error: collisionCheck.reason || "Collision lock held by another agent.",
      };
    }
  }

  // Respect STOP: no text messages at all, and nothing automated on other channels.
  if (thread.metadata?.optedOut === true && (input.channel === "sms" || !input.senderUserId)) {
    return {
      success: false,
      messageId: "",
      provider: "none",
      externalMessageId: "",
      deliveryStatus: "unavailable",
      channel: input.channel,
      error: "This customer sent STOP. They must send START before you can message them again.",
    };
  }

  // Mandatory Correction 12: Outbound Idempotency Check
  const idempotencyKey = input.metadata?.idempotencyKey;
  let failedMessageId: string | undefined;
  if (idempotencyKey) {
    const { data: existingMsg } = await supabase
      .from("inbox_messages")
      .select("id, provider, external_message_id, delivery_status, updated_at")
      .eq("workspace_id", input.workspaceId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    // A message that never went out may be tried again.
    if (existingMsg?.delivery_status === "failed") failedMessageId = existingMsg.id;
    else if (existingMsg) {
      // Still claimed after a minute: the server stopped mid-send, so nobody knows if it went out
      const abandoned = existingMsg.provider === "pending" && Date.now() - Date.parse(existingMsg.updated_at) > 60_000;
      return {
        success: !abandoned,
        messageId: existingMsg.id,
        provider: existingMsg.provider,
        externalMessageId: existingMsg.external_message_id || "",
        deliveryStatus: existingMsg.delivery_status as ChannelDeliveryState,
        channel: input.channel,
      };
    }
  }

  // 3. Resolve credentials server-side from workspace integration or platform
  const { credentials, isSharedPlatform } = await resolveWorkspaceChannelCredentials(
    supabase,
    input.workspaceId,
    input.channel
  );

  // 4. Pre-reserve billable quota before dispatching external action
  let reservationId: string | undefined;
  if (["whatsapp", "whatsapp_group", "sms", "email", "instagram", "messenger"].includes(input.channel)) {
    const metricName = resolveChannelBillableMetric(input.channel);
    try {
      if (input.channel === "sms" && !input.senderUserId) {
        await assertPlanCaps(supabase, await getWorkspaceSubscription(supabase, input.workspaceId), { workspaceId: input.workspaceId, sms: true, conversation: false });
      }
      const reservation = await reserveWorkspaceQuota(supabase, {
        workspaceId: input.workspaceId,
        metricName,
        quantity: 1,
        actorUserId: input.senderUserId,
        metadata: {
          threadId: input.threadId,
          channel: input.channel,
          isSharedPlatform,
        },
      });
      reservationId = reservation.reservationId;
    } catch (quotaErr) {
      if (quotaErr instanceof BillingRequiredError) {
        return {
          success: false,
          messageId: "",
          provider: "none",
          externalMessageId: "",
          deliveryStatus: "unavailable",
          channel: input.channel,
          error: `Message quota exhausted for workspace: ${quotaErr.message}`,
        };
      }
      throw quotaErr;
    }
  }

  // Claim the key before sending, so two simultaneous requests send one message
  let claimedMessageId: string | undefined;
  if (idempotencyKey) {
    const claim = failedMessageId
      ? supabase
          .from("inbox_messages")
          .update({ delivery_status: "pending", updated_at: new Date().toISOString() })
          .eq("id", failedMessageId)
          .eq("workspace_id", input.workspaceId)
          .eq("delivery_status", "failed")
      : supabase.from("inbox_messages").insert({
          workspace_id: input.workspaceId,
          thread_id: input.threadId,
          direction: "outbound",
          provider: "pending",
          idempotency_key: idempotencyKey,
          content: input.body,
          delivery_status: "pending",
          message_type: "text",
        });
    const { data: claimed, error: claimError } = await claim.select("id").maybeSingle();
    claimedMessageId = claimed?.id;
    if (!claimedMessageId) {
      if (reservationId) {
        await releaseWorkspaceQuota(credentialReader(supabase), {
          workspaceId: input.workspaceId,
          quantity: 1,
          reservationId,
          reason: "Message was already being sent, or could not be saved",
        }).catch((error) => console.error("Quota refund failed:", error instanceof Error ? error.message : "unknown error"));
      }
      const alreadySending = !claimError || claimError.code === "23505";
      return {
        success: alreadySending,
        messageId: "",
        provider: "none",
        externalMessageId: "",
        deliveryStatus: alreadySending ? "queued" : "failed",
        channel: input.channel,
        error: alreadySending ? undefined : `Failed to save outbound message: ${claimError?.message}`,
      };
    }
  }

  // 5. Dispatch to Channel Provider
  const dispatchResult = await sendChannelProviderMessage({
    channel: input.channel,
    recipient: input.recipient,
    body: input.body,
    metadata: {
      ...(input.metadata || {}),
      isSharedPlatform,
    },
    credentials,
  });

  // If dispatch failed or channel unavailable, refund/release reserved quota
  if (dispatchResult.status === "failed" || dispatchResult.status === "unavailable") {
    if (reservationId) {
      await releaseWorkspaceQuota(credentialReader(supabase), {
        workspaceId: input.workspaceId,
        quantity: 1,
        reservationId,
        reason: `Channel dispatch ${dispatchResult.status}: ${dispatchResult.error || "unknown"}`,
      }).catch((error) => console.error("Quota refund failed:", error instanceof Error ? error.message : "unknown error"));
    }
  }

  const now = new Date().toISOString();

  // 6. Persist outbound message in public.inbox_messages
  const messageRow = {
    workspace_id: input.workspaceId,
    thread_id: input.threadId,
    direction: "outbound",
    provider: dispatchResult.provider,
    external_message_id:
      input.channel === "telegram" && dispatchResult.externalId
        ? telegramMessageKey(input.recipient, dispatchResult.externalId)
        : dispatchResult.externalId,
    idempotency_key: idempotencyKey || null,
    content: input.body,
    delivery_status:
      dispatchResult.status === "queued"
        ? "pending"
        : dispatchResult.status === "unavailable"
          ? "failed"
          : dispatchResult.status,
    last_delivery_error: dispatchResult.error || null,
    retry_count: dispatchResult.status === "failed" ? 1 : 0,
    message_type: input.metadata?.stripeCheckoutUrl ? "payment_request" : "text",
    metadata: {
      ...(input.metadata || {}),
      channel: input.channel,
      recipient: input.recipient,
      senderName: input.senderName || "Operator",
      isSharedPlatform,
    },
    created_at: now,
    updated_at: now,
  };
  const { data: insertedMessage, error: msgErr } = await (claimedMessageId
    ? supabase.from("inbox_messages").update(messageRow).eq("id", claimedMessageId).eq("workspace_id", input.workspaceId)
    : supabase.from("inbox_messages").insert(messageRow)
  )
    .select("id")
    .single();

  if (msgErr) {
    return {
      success: false,
      messageId: "",
      provider: dispatchResult.provider,
      externalMessageId: dispatchResult.externalId || "",
      deliveryStatus: "failed",
      channel: input.channel,
      error: `Failed to persist outbound message: ${msgErr.message}`,
    };
  }

  // 7. Update thread state (last message, unread count reset)
  // Read it again: the customer may have sent STOP, or a person taken over, while this was sending
  const { data: latestThread } = await supabase
    .from("inbox_threads")
    .select("metadata")
    .eq("id", input.threadId)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();
  await supabase
    .from("inbox_threads")
    .update({
      last_message_at: now,
      // A reminder is not an answer: the customer's unread message still waits for the owner.
      ...(input.metadata?.keepUnread ? {} : { unread_count: 0 }),
      metadata: {
        ...(latestThread?.metadata ?? thread.metadata ?? {}),
        lastMessageSnippet: input.body,
        lastOutboundChannel: input.channel,
      },
      updated_at: now,
    })
    .eq("id", input.threadId)
    .eq("workspace_id", input.workspaceId);

  // 8. Record First Response for SLA compliance
  await recordFirstResponseDelivered(supabase, input.workspaceId, input.threadId);

  // 9. Audit log in omnichannel_dispatch_logs
  await supabase.from("omnichannel_dispatch_logs").insert({
    workspace_id: input.workspaceId,
    thread_id: input.threadId,
    message_id: insertedMessage.id,
    channel: input.channel,
    provider: dispatchResult.provider,
    recipient: input.recipient,
    external_message_id: dispatchResult.externalId,
    status: dispatchResult.status === "unavailable" ? "failed" : dispatchResult.status,
    payload: {
      bodyLength: input.body.length,
      hasPayment: Boolean(input.metadata?.stripeCheckoutUrl),
      isSharedPlatform,
    },
    created_at: now,
  });

  return {
    success: dispatchResult.status !== "failed" && dispatchResult.status !== "unavailable",
    messageId: insertedMessage.id,
    provider: dispatchResult.provider,
    externalMessageId: dispatchResult.externalId || "",
    deliveryStatus: dispatchResult.status,
    channel: input.channel,
    error: dispatchResult.error,
  };
}

export interface DeliveryCallbackInput {
  workspaceId: string;
  externalMessageId: string;
  deliveryStatus: "delivered" | "failed" | "read" | "undelivered";
  provider: string;
  errorMessage?: string;
  rawPayload?: Record<string, any>;
  occurredAt?: string;
}

/**
 * Processes an authenticated provider delivery receipt callback (e.g. WhatsApp status webhook,
 * Twilio statusCallback, Resend delivery event) and transitions message state to verified 'delivered'.
 */
export async function updateOmnichannelDeliveryStatus(
  supabase: SupabaseClient,
  input: DeliveryCallbackInput
): Promise<{ success: boolean; messageId?: string; updatedStatus: string }> {
  const { data: message, error: findErr } = await supabase
    .from("inbox_messages")
    .select("id, thread_id, delivery_status, thread:inbox_threads(channel, external_thread_id)")
    .eq("external_message_id", input.externalMessageId)
    .eq("workspace_id", input.workspaceId)
    .maybeSingle();

  if (findErr || !message) {
    return {
      success: false,
      updatedStatus: "not_found",
    };
  }

  const now = input.occurredAt || new Date().toISOString();
  const status = input.deliveryStatus === "undelivered" ? "failed" : input.deliveryStatus;
  const thread = message.thread as unknown as { channel: string; external_thread_id: string | null } | null;

  await supabase
    .from("inbox_messages")
    .update({
      delivery_status: status,
      updated_at: now,
    })
    .eq("id", message.id)
    .eq("workspace_id", input.workspaceId);

  await supabase.from("omnichannel_dispatch_logs").insert({
    workspace_id: input.workspaceId,
    thread_id: message.thread_id,
    message_id: message.id,
    channel: thread?.channel ?? "crm",
    provider: input.provider,
    recipient: thread?.external_thread_id ?? "unknown",
    external_message_id: input.externalMessageId,
    status: status === "read" ? "delivered" : status,
    payload: {
      deliveryCallback: true,
      rawPayload: input.rawPayload || {},
      errorMessage: input.errorMessage || null,
    },
    created_at: now,
  });

  return {
    success: true,
    messageId: message.id,
    updatedStatus: input.deliveryStatus,
  };
}
