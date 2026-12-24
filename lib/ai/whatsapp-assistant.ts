import { geminiText, GEMINI_FALLBACK_MODEL, GEMINI_PRIMARY_MODEL } from "@/lib/ai/gemini-text";
import { clockPrompt } from "@/lib/ai/clock";
import { wantsPerson } from "@/lib/ai/person-request";
import { industryPrompt } from "@/lib/industries/packs";
import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import https from "node:https";
import type { SupabaseClient } from "@supabase/supabase-js";
import { billingAlert, getWorkspaceBotConfig, handoffAlert, NO_BOOKING_LINK, redactPii, unansweredAlert } from "@/lib/ai/telegram-assistant";
import { optOutConfirmation, optOutRequest, setThreadOptOut } from "@/lib/messaging/opt-out";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { assertPlanCaps } from "@/lib/billing/plan-caps";
import { bookingFor, bookingReply, redactCustomer, withoutBookings } from "@/lib/booking/desk";
import { assertWorkspaceEntitlement, BillingRequiredError, recordVerifiedWorkspaceUsage } from "@/lib/billing/entitlements";
import { WHATSAPP_RUNTIME_ADAPTER } from "@/lib/integrations/providers/whatsapp/adapter";
import { WHATSAPP_ACTION_CAPABILITY_IDS } from "@/types/integration-whatsapp";
import { getIntegrationCredentials } from "@/lib/integrations/credentials";
import { whatsappTransportHeaders, whatsappTransportMessageEndpoint } from "@/lib/integrations/providers/whatsapp/transport";
import { getWorkspaceKnowledgeGrounding } from "@/lib/knowledge/service";
import { dispatchOmnichannelMessage } from "@/lib/omnichannel/dispatch";

export interface WhatsAppAIMessageInput {
  supabase: SupabaseClient;
  workspaceId: string;
  integrationId: string;
  threadId: string;
  recipientPhone: string;
  inboundText: string;
  senderName: string;
  /** The provider's ID of the customer's message. */
  inboundWamid: string;
  /** Text messages use the same receptionist, sent through Twilio. */
  channel?: "whatsapp" | "sms";
}

export interface WhatsAppAIResponseResult {
  replyText: string;
  deliveryStatus: "sent" | "failed";
  outboundWamid?: string;
  error?: string;
  skippedReason?: string;
}

/**
 * Calls Google Gemini LLM with strict 8-second timeout, primary/fallback failover,
 * and prompt guardrails.
 */
async function callGeminiAPI(
  apiKey: string,
  sanitizedPrompt: string,
  systemInstruction: string,
  history: Array<{ role: "user" | "model"; text: string }> = []
): Promise<string | null> {
  const models = [GEMINI_PRIMARY_MODEL, GEMINI_FALLBACK_MODEL];

  for (const model of models) {
    const contents: any[] = [];
    for (const h of history) {
      contents.push({
        role: h.role,
        parts: [{ text: redactPii(h.text) }],
      });
    }
    contents.push({
      role: "user",
      parts: [{ text: sanitizedPrompt }],
    });

    const body = JSON.stringify({
      contents,
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      generationConfig: {
        maxOutputTokens: 500,
        temperature: 0.3,
        topP: 0.8,
      },
    });

    try {
      const reply = await new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => {
          req.destroy(new Error("Gemini API timeout (8000ms exceeded)"));
        }, 8000);

        const req = https.request(
          {
            hostname: "generativelanguage.googleapis.com",
            path: `/v1beta/models/${model}:generateContent?key=${apiKey}`,
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Content-Length": Buffer.byteLength(body),
            },
          },
          (res) => {
            clearTimeout(timeout);
            let responseData = "";
            res.on("data", (chunk) => (responseData += chunk));
            res.on("end", () => {
              try {
                const json = JSON.parse(responseData);
                if (res.statusCode === 200 && geminiText(json)) {
                  resolve(geminiText(json));
                } else {
                  reject(new Error(json.error?.message || `HTTP ${res.statusCode}`));
                }
              } catch (e) {
                reject(e);
              }
            });
          }
        );

        req.on("error", (e) => {
          clearTimeout(timeout);
          reject(e);
        });

        req.write(body);
        req.end();
      });

      if (reply) return reply;
    } catch (err) {
      // Failover to next model
      continue;
    }
  }

  return null;
}

/**
 * Intelligent 24/7 AI conversational receptionist engine for WhatsApp and text messages.
 * Respects entitlements, human handoff, bot grounding, and sends reply via WhatsApp Graph API.
 */
export async function generateAndSendWhatsAppAIResponse(
  input: WhatsAppAIMessageInput
): Promise<WhatsAppAIResponseResult> {
  const {
    supabase,
    workspaceId,
    integrationId,
    threadId,
    recipientPhone,
    inboundText,
    senderName,
    inboundWamid,
    channel = "whatsapp",
  } = input;
  const sendReply = channel === "sms" ? sendSmsOutbound : sendWhatsAppOutbound;

  // 1. Thread-level AI-off and Human Handoff Enforcement
  const { data: thread } = await supabase
    .from("inbox_threads")
    .select("id, contact_id, metadata, priority")
    .eq("id", threadId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  const threadMeta = (thread?.metadata || {}) as Record<string, any>;

  // STOP and START always work, even while a person is handling the chat.
  const optOut = optOutRequest(inboundText);
  if (optOut === "stop" && threadMeta.optedOut !== true) {
    await setThreadOptOut(supabase, workspaceId, threadId, true);
    const { config, brandName: name } = await getWorkspaceBotConfig(supabase, workspaceId);
    const confirmation = optOutConfirmation(config.business_name || name);
    const sent = await sendReply({
      supabase,
      workspaceId,
      integrationId,
      threadId,
      recipientPhone,
      text: confirmation,
      inboundWamid,
    });
    return { replyText: confirmation, ...sent, skippedReason: "customer_opted_out" };
  }
  const paused = threadMeta.aiBotEnabled === false || threadMeta.humanHandoff === true;
  if (optOut === "start" && (threadMeta.optedOut === true || paused)) {
    await setThreadOptOut(supabase, workspaceId, threadId, false);
    Object.assign(threadMeta, { optedOut: false, aiBotEnabled: true, humanHandoff: false });
  } else if (threadMeta.optedOut === true) {
    return { replyText: "", deliveryStatus: "failed", skippedReason: "customer_opted_out" };
  }

  if (paused && optOut !== "start") {
    return {
      replyText: "",
      deliveryStatus: "failed",
      skippedReason: "human_handoff_active",
    };
  }

  // 2. Resolve Bot Configuration & Master Switch
  const { config: botConfig, brandName } = await getWorkspaceBotConfig(supabase, workspaceId);
  const businessName = botConfig.business_name || brandName;

  if (!botConfig.ai_enabled) {
    return {
      replyText: "",
      deliveryStatus: "failed",
      skippedReason: "master_ai_disabled",
    };
  }

  // 3. Human escalation check in free text
  if (wantsPerson(inboundText)) {
    await supabase
      .from("inbox_threads")
      .update({
        priority: "urgent",
        metadata: {
          ...threadMeta,
          aiBotEnabled: false,
          humanHandoff: true,
          humanRequestedAt: new Date().toISOString(),
        },
      })
      .eq("id", threadId)
      .eq("workspace_id", workspaceId);

    const alerted = await alertWorkspaceOwners(supabase, handoffAlert(workspaceId, threadId, channel === "sms" ? "text message" : "WhatsApp"));
    const handoffNotice = alerted
      ? `Our team at ${businessName} has been alerted and will reply to you here. Send START to use the automated assistant again.`
      : `Your request is saved for our team at ${businessName}, who will reply to you here. Send START to use the automated assistant again.`;
    const sendResult = await sendReply({
      supabase,
      workspaceId,
      integrationId,
      threadId,
      recipientPhone,
      text: handoffNotice,
      inboundWamid,
    });
    return { replyText: handoffNotice, ...sendResult };
  }

  // 4. Entitlement & Quota Verification
  try {
    const plan = await assertWorkspaceEntitlement(supabase, workspaceId, {
      requiredMessages: 1,
    });
    await assertPlanCaps(supabase, plan, { workspaceId, threadId, sms: channel === "sms", conversation: true });
  } catch (billingErr) {
    // A database hiccup is not a billing problem, so let the job retry.
    if (!(billingErr instanceof BillingRequiredError)) throw billingErr;
    await alertWorkspaceOwners(supabase, billingAlert(workspaceId, billingErr.message));
    return {
      replyText: "",
      deliveryStatus: "failed",
      error: billingErr.message,
      skippedReason: "billing_or_quota_exceeded",
    };
  }

  /** Texts are counted when sent. */
  const count = async (sendResult: Awaited<ReturnType<typeof sendReply>>) => {
    if (channel !== "whatsapp" || sendResult.deliveryStatus !== "sent") return;
    try {
      await recordVerifiedWorkspaceUsage(supabase, {
        workspaceId,
        metricName: "whatsapp_outbound",
        quantity: 1,
        idempotencyKey: `usage_${sendResult.outboundWamid || inboundWamid}`,
        metadata: {
          wamid: sendResult.outboundWamid,
          inboundWamid,
          channel: "whatsapp",
        },
      });
    } catch (usageErr) {
      console.error("WhatsApp usage was not recorded:", usageErr instanceof Error ? usageErr.message : "unknown error");
    }
  };

  // Booking runs on fixed rules, so it is free and customer details never reach an AI.
  const booking = await bookingReply({ supabase, workspaceId, threadId, contactId: thread?.contact_id, config: botConfig, messageKey: inboundWamid }, inboundText);
  if (booking) {
    const sent = await sendReply({ supabase, workspaceId, integrationId, threadId, recipientPhone, text: booking, inboundWamid, booking: true });
    await count(sent);
    return { replyText: booking, ...sent };
  }

  // 5. Fetch past conversation history (up to 10 messages)
  const history: Array<{ role: "user" | "model"; text: string }> = [];
  try {
    const { data: pastMsgs } = await supabase
      .from("inbox_messages")
      .select("direction, content, message_type, metadata")
      .eq("thread_id", threadId)
      .order("created_at", { ascending: false })
      .limit(10);

    if (pastMsgs && pastMsgs.length > 0) {
      for (const m of withoutBookings(pastMsgs.reverse())) {
        if (m.message_type !== "system" && m.content && m.content.trim()) {
          history.push({
            role: m.direction === "inbound" ? "user" : "model",
            text: m.content.trim(),
          });
        }
      }
    }
  } catch {
    // Non-fatal history retrieval
  }

  // 6. Resolve Gemini Key
  let geminiKey = process.env.GEMINI_API_KEY?.trim() || "";
  if (!geminiKey) {
    const { data: integs } = await supabase
      .from("integrations")
      .select("id, provider")
      .eq("workspace_id", workspaceId)
      .eq("provider", "google_gemini");

    if (integs && integs.length > 0) {
      for (const integ of integs) {
        try {
          const decrypted = await getIntegrationCredentials(supabase, workspaceId, integ.id);
          const foundKey = decrypted?.values?.gemini_api_key || decrypted?.values?.api_key;
          if (foundKey && foundKey.trim()) {
            geminiKey = foundKey.trim();
            break;
          }
        } catch {}
      }
    }
  }

  // 7. Grounded System Prompt
  const formattedServices = (botConfig.services || [])
    .map((s, idx) => `${idx + 1}. ${s.name}: ${s.description} (Price: ${s.price || "not listed, the team will confirm"}${s.duration ? `, Duration: ${s.duration}` : ""})`)
    .join("\n");

  const formattedFaqs = (botConfig.faqs || [])
    .map((f) => `Q: ${f.question}\nA: ${f.answer}`)
    .join("\n\n");

  const { groundingPrompt } = await getWorkspaceKnowledgeGrounding(supabase, workspaceId, { customerFacing: true });

  const systemInstruction = `You are the official 24/7 AI Receptionist & Business Assistant representing "${businessName}" on ${channel === "sms" ? "text messages (SMS)" : "WhatsApp"}.

CRITICAL IDENTITY RULES:
1. You represent "${businessName}". You MUST NOT mention J10 NEXUS unless "${businessName}" is explicitly J10 NEXUS.
2. Answer questions accurately and exclusively about "${businessName}", its services, pricing, business hours, and policies.
3. If a question is in Spanish, answer in natural fluent Spanish. If in French, answer in French. Match the user's language automatically.
4. Tone: ${botConfig.tone.toUpperCase()} (professional, helpful, concise).
5. Never invent or hallucinate prices, availability, or policies not provided in the knowledge base below.
6. If you are uncertain or the user asks for something outside your knowledge, politely offer to connect them with a human specialist.

BUSINESS PROFILE:
- Business Name: ${businessName}
- Overview: ${botConfig.description || "Not provided. Say you do not have this information and offer a team member."}
- Business Hours: ${botConfig.business_hours || "Not provided. Say you do not have this information and offer a team member."}
- Booking Link: ${botConfig.booking_link || NO_BOOKING_LINK}
- Escalation: ${botConfig.escalation_instructions}

SERVICES & PRICING:
${formattedServices || "Not provided. Say you do not have this information and offer a team member."}
${botConfig.pricing_details ? `Additional Pricing Notes: ${botConfig.pricing_details}` : ""}

FREQUENTLY ASKED QUESTIONS (FAQS):
${formattedFaqs || "No specific FAQs provided."}
${groundingPrompt ? `\nCOMPANY KNOWLEDGE:\n${groundingPrompt}\n` : ""}
${clockPrompt(botConfig.timezone)}

${industryPrompt(botConfig.industry, Boolean(bookingFor(botConfig)))}

RESPONSE GUIDELINES:
${channel === "sms"
    ? "- Keep each text under 300 characters. Plain text only: no markdown, no emoji."
    : "- Keep WhatsApp messages concise (2 to 4 punchy sentences or clear bullet points).\n- Do not use markdown headers (###). Simple bolding (*word*) is acceptable on WhatsApp."}
- Proactively guide the customer to book an appointment or speak with a specialist when relevant.`;

  let replyText = "";
  if (geminiKey) {
    try {
      const { data: contact } = thread?.contact_id
        ? await supabase.from("contacts").select("name").eq("id", thread.contact_id).eq("workspace_id", workspaceId).maybeSingle()
        : { data: null };
      const safe = (text: string) => redactCustomer(text, contact?.name || senderName);
      const safeHistory = history.map((item) => ({ ...item, text: safe(item.text) }));
      const aiResponse = await callGeminiAPI(geminiKey, safe(inboundText), systemInstruction, safeHistory);
      if (aiResponse) {
        replyText = aiResponse;
      }
    } catch {
      // Non-fatal
    }
  }

  // Fallover message if LLM is unavailable
  if (!replyText) {
    await alertWorkspaceOwners(supabase, unansweredAlert(workspaceId, threadId));
    replyText = `Thank you for reaching out to ${businessName}. Your message is saved for our team, who will reply to you here.`;
  }

  // 8. Dispatch Outbound Reply to WhatsApp
  const sendResult = await sendReply({
    supabase,
    workspaceId,
    integrationId,
    threadId,
    recipientPhone,
    text: replyText,
    inboundWamid,
  });

  // 9. Count the reply
  await count(sendResult);

  return {
    replyText,
    ...sendResult,
  };
}

/** Sends a text through the business's own Twilio number. Quota, STOP and the inbox copy are handled there. */
async function sendSmsOutbound(args: Parameters<typeof sendWhatsAppOutbound>[0]): ReturnType<typeof sendWhatsAppOutbound> {
  const sent = await dispatchOmnichannelMessage(args.supabase, {
    workspaceId: args.workspaceId,
    threadId: args.threadId,
    channel: "sms",
    recipient: args.recipientPhone,
    body: args.text,
    senderName: "AI Receptionist",
    metadata: { idempotencyKey: `reply_${args.inboundWamid}`, is_ai_generated: true, ...(args.booking ? { booking: true } : {}) },
  });
  return sent.success
    ? { deliveryStatus: "sent", outboundWamid: sent.externalMessageId || undefined }
    : { deliveryStatus: "failed", error: sent.error || "send_failed" };
}

/**
 * Sends outbound message to WhatsApp via WHATSAPP_RUNTIME_ADAPTER or direct Graph API.
 * Stores outbound message in inbox_messages idempotently.
 */
async function sendWhatsAppOutbound(args: {
  supabase: SupabaseClient;
  workspaceId: string;
  integrationId: string;
  threadId: string;
  recipientPhone: string;
  text: string;
  inboundWamid: string;
  booking?: boolean;
}): Promise<{ deliveryStatus: "sent" | "failed"; outboundWamid?: string; error?: string }> {
  const {
    supabase,
    workspaceId,
    integrationId,
    threadId,
    recipientPhone,
    text,
    inboundWamid,
  } = args;

  const outboundIdempotencyKey = `reply_${inboundWamid}`;

  // Check if outbound reply already recorded for this inbound wamid
  const { data: existingOutbound } = await supabase
    .from("inbox_messages")
    .select("id, external_message_id, delivery_status")
    .eq("workspace_id", workspaceId)
    .eq("idempotency_key", outboundIdempotencyKey)
    .maybeSingle();

  if (existingOutbound?.external_message_id) {
    return {
      deliveryStatus: existingOutbound.delivery_status === "sent" ? "sent" : "failed",
      outboundWamid: existingOutbound.external_message_id,
    };
  }

  // Resolve integration credentials & config
  const { data: integrationRow } = await supabase
    .from("integrations")
    .select("id, workspace_id, public_configuration, environment")
    .eq("id", integrationId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (!integrationRow) {
    return { deliveryStatus: "failed", error: "integration_not_found" };
  }

  let credentials;
  try {
    credentials = await getIntegrationCredentials(supabase, workspaceId, integrationId);
  } catch (credErr) {
    return {
      deliveryStatus: "failed",
      error: credErr instanceof Error ? credErr.message : "credential_retrieval_failed",
    };
  }

  const transport = integrationRow.public_configuration?.transport === "360dialog" ? "360dialog" as const : "meta_cloud" as const;
  const accessToken = credentials?.values?.[transport === "360dialog" ? "api_key" : "access_token"]?.trim();
  const publicConfig = (integrationRow.public_configuration || {}) as Record<string, any>;
  const phoneNumberId = publicConfig.phone_number_id ? String(publicConfig.phone_number_id).trim() : "";

  if (!accessToken || (transport === "meta_cloud" && !phoneNumberId)) {
    return {
      deliveryStatus: "failed",
      error: "whatsapp_credentials_or_phone_id_missing",
    };
  }

  const digits = recipientPhone.replace(/\D/g, "");
  const version = publicConfig.graph_api_version || process.env.META_WHATSAPP_GRAPH_API_VERSION || "v26.0";
  const url = whatsappTransportMessageEndpoint({
    transport,
    mode: publicConfig.sandbox === true ? "sandbox" : "live",
    phoneNumberId,
    graphApiVersion: version,
  });

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: digits,
    type: "text",
    text: {
      preview_url: false,
      body: text,
    },
  };

  let outboundWamid: string | undefined = undefined;
  let deliveryError: string | null = null;
  let isDelivered = false;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        ...whatsappTransportHeaders({ transport, credential: accessToken }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => null);

    if (res.ok && data?.messages?.[0]?.id) {
      isDelivered = true;
      outboundWamid = String(data.messages[0].id);
    } else {
      deliveryError = data?.error?.message || `HTTP ${res.status}`;
    }
  } catch (networkErr: any) {
    deliveryError = networkErr?.message || "network_send_failure";
  }

  // Insert outbound message into inbox_messages
  try {
    await supabase.from("inbox_messages").insert({
      workspace_id: workspaceId,
      thread_id: threadId,
      direction: "outbound",
      provider: "whatsapp",
      external_message_id: outboundWamid || null,
      idempotency_key: outboundIdempotencyKey,
      content: text,
      delivery_status: isDelivered ? "sent" : "failed",
      last_delivery_error: deliveryError,
      message_type: "text",
      metadata: {
        inbound_wamid: inboundWamid,
        recipient_phone: digits,
        is_ai_generated: true,
        ...(args.booking ? { booking: true } : {}),
      },
    });

    // Update thread last_message_at
    await supabase
      .from("inbox_threads")
      .update({
        last_message_at: new Date().toISOString(),
      })
      .eq("id", threadId)
      .eq("workspace_id", workspaceId);
  } catch (dbErr) {
    // Database record notice
  }

  if (isDelivered && outboundWamid) {
    return { deliveryStatus: "sent", outboundWamid };
  }

  return { deliveryStatus: "failed", error: deliveryError || "send_failed" };
}
