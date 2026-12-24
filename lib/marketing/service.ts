import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ABTestMetrics,
  AudienceSegment,
  CampaignChannel,
  CopyVariation,
  GenerateCopyResult,
  MarketingCampaign,
  MarketingSummary,
} from "@/types/marketing";
import { getWorkspaceKnowledgeGrounding } from "@/lib/knowledge/service";
import { runJ10AI } from "@/lib/ai/runtime";
import { stripEmojis } from "@/lib/website/service";
export { stripEmojis };

export const CHANNEL_LABELS: Record<CampaignChannel, string> = {
  whatsapp: "WhatsApp",
  email: "Email",
  sms: "Text message",
  social: "Social post",
};

export const SEGMENT_LABELS: Record<AudienceSegment, string> = {
  all: "Everyone",
  leads: "Leads",
  prospects: "Prospects",
  customers: "Customers",
};

export async function getCRMAudienceCounts(
  supabase: SupabaseClient,
  workspaceId: string,
): Promise<{ all: number; leads: number; prospects: number; customers: number }> {
  try {
    const { data, error } = await supabase
      .from("contacts")
      .select("type")
      .eq("workspace_id", workspaceId);

    if (error || !data) {
      return { all: 0, leads: 0, prospects: 0, customers: 0 };
    }

    const contacts = data as Array<{ type?: string }>;
    return {
      all: contacts.length,
      leads: contacts.filter((c) => c.type === "Lead").length,
      prospects: contacts.filter((c) => c.type === "Prospect").length,
      customers: contacts.filter((c) => c.type === "Customer").length,
    };
  } catch {
    return { all: 0, leads: 0, prospects: 0, customers: 0 };
  }
}

export function computeMarketingSummary(
  campaigns: MarketingCampaign[],
  audienceCounts: { all: number; leads: number; prospects: number; customers: number },
): MarketingSummary {
  const totalCampaigns = campaigns.length;
  const activeBroadcasts = campaigns.filter(
    (c) => c.status === "sending" || c.status === "scheduled",
  ).length;

  let totalAudienceReached = 0;
  let totalDelivered = 0;
  let totalReplied = 0;

  for (const c of campaigns) {
    totalAudienceReached += c.sent_count || 0;
    totalDelivered += c.delivered_count || 0;
    totalReplied += c.replied_count || 0;
  }

  const avgEngagementRate =
    totalDelivered > 0 ? Math.round((totalReplied / totalDelivered) * 1000) / 10 : 0;

  return {
    totalCampaigns,
    activeBroadcasts,
    totalAudienceReached,
    avgEngagementRate,
    audienceCounts,
  };
}

export function computeABTestMetrics(
  campaignA: MarketingCampaign,
  campaignB: MarketingCampaign,
): ABTestMetrics {
  const sentA = Math.max(1, campaignA.sent_count || 1);
  const sentB = Math.max(1, campaignB.sent_count || 1);

  const deliveredA = campaignA.delivered_count || 0;
  const deliveredB = campaignB.delivered_count || 0;

  const readA = campaignA.read_count || 0;
  const readB = campaignB.read_count || 0;

  const repliedA = campaignA.replied_count || 0;
  const repliedB = campaignB.replied_count || 0;

  const readRateA = deliveredA > 0 ? Math.round((readA / deliveredA) * 1000) / 10 : 0;
  const readRateB = deliveredB > 0 ? Math.round((readB / deliveredB) * 1000) / 10 : 0;

  const replyRateA = deliveredA > 0 ? Math.round((repliedA / deliveredA) * 1000) / 10 : 0;
  const replyRateB = deliveredB > 0 ? Math.round((repliedB / deliveredB) * 1000) / 10 : 0;

  let winner: "A" | "B" | "Tied" = "Tied";
  let upliftPercent = 0;

  if (replyRateA > replyRateB) {
    winner = "A";
    upliftPercent = replyRateB > 0 ? Math.round(((replyRateA - replyRateB) / replyRateB) * 1000) / 10 : 100;
  } else if (replyRateB > replyRateA) {
    winner = "B";
    upliftPercent = replyRateA > 0 ? Math.round(((replyRateB - replyRateA) / replyRateA) * 1000) / 10 : 100;
  }

  return {
    variantA: {
      id: campaignA.id,
      name: stripEmojis(campaignA.name),
      sent: sentA,
      delivered: deliveredA,
      read: readA,
      replied: repliedA,
      readRate: readRateA,
      replyRate: replyRateA,
    },
    variantB: {
      id: campaignB.id,
      name: stripEmojis(campaignB.name),
      sent: sentB,
      delivered: deliveredB,
      read: readB,
      replied: repliedB,
      readRate: readRateB,
      replyRate: replyRateB,
    },
    winner,
    upliftPercent,
  };
}

export async function generateMarketingCopy({
  supabase,
  workspaceId,
  objective,
  channel,
  tone = "Friendly and clear",
  targetAudience = "leads",
}: {
  supabase: SupabaseClient;
  workspaceId: string;
  objective: string;
  channel: CampaignChannel;
  tone?: string;
  targetAudience?: AudienceSegment;
}): Promise<GenerateCopyResult> {
  const startedAt = performance.now();

  const { groundingPrompt } = await getWorkspaceKnowledgeGrounding(supabase, workspaceId, { customerFacing: true });

  const short = channel === "whatsapp" || channel === "sms";
  const instructions = `You write short messages that a small business sends to its own customers.
Write exactly 3 different versions of the message the owner asks for.
Sent by: ${CHANNEL_LABELS[channel]}
Read by: ${targetAudience === "customers" ? "people who already bought from the business" : targetAudience === "all" ? "everyone the business knows" : "people who asked but have not bought yet"}
Tone: ${tone}

Rules:
- Sound like the owner talking to one person. Plain words, no hype, no emojis.
- ${short ? "Under 300 characters." : "Under 120 words."}
- Start with "Hi {{name}}," exactly like that. It becomes the customer's first name.
- End with one easy next step, such as replying to the message.
- Use only facts from the owner's request or the list below. Never invent a price, discount, date, or deadline.
- Never mention J10 or that this was written by software.

Facts about the business:
${groundingPrompt || "None written down yet. Stay with what the owner's request says."}

Put "--- VARIATION [N]: [TITLE] ---" on its own line before each version. After it, write only the message itself, with no labels.`;

  const inputPrompt = `The owner wants to say: ${objective}`;

  const aiResult = await runJ10AI({
    task: "content_generation",
    preference: "Automatic",
    maxOutputTokens: 1200,
    temperature: 0.7,
    instructions,
    input: inputPrompt,
  });

  const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

  // Parse variations
  const text = aiResult.text;
  const variations: CopyVariation[] = [];

  for (const section of text.split(/---\s*VARIATION\s*\d+:?\s*/i).slice(1)) {
    const [heading, ...lines] = section.trim().split("\n");
    // Only the message goes to customers, never the heading above it.
    const message = stripEmojis(lines.join("\n").trim());
    if (!message) continue;
    variations.push({
      id: `var-${variations.length + 1}`,
      title: stripEmojis(heading.replace(/-+\s*$/, "").trim()) || `Version ${variations.length + 1}`,
      hook: message.split("\n")[0],
      body: message,
      callToAction: "",
      fullCopy: message,
    });
  }

  if (!variations.length && text.trim()) {
    const message = stripEmojis(text.trim());
    variations.push({ id: "var-1", title: "Version 1", hook: message.split("\n")[0], body: message, callToAction: "", fullCopy: message });
  }

  return {
    objective: stripEmojis(objective),
    channel,
    tone: stripEmojis(tone),
    variations: variations.slice(0, 3),
    model: aiResult.displayModel,
    latencyMs: durationMs,
    tokensUsed: aiResult.usage?.totalTokens || 250,
  };
}

export const SEED_MARKETING_CAMPAIGNS: MarketingCampaign[] = [
  {
    id: "camp-seed-1",
    user_id: "system",
    name: "Enterprise AI Automation Q3 Outreach",
    channel: "whatsapp",
    audience_segment: "prospects",
    status: "completed",
    target_count: 350,
    sent_count: 340,
    delivered_count: 334,
    read_count: 298,
    replied_count: 88,
    message_template: "Hello from J10 NEXUS. We have prepared an executive demonstration showing how autonomous AI specialists cut response time by 90%. Reply DEMO to receive the private link.",
    scheduled_at: null,
    completed_at: new Date(Date.now() - 86400000 * 3).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "camp-seed-2",
    user_id: "system",
    name: "J10 NEXUS Platform Launch - Priority Access",
    channel: "whatsapp",
    audience_segment: "leads",
    status: "completed",
    target_count: 530,
    sent_count: 520,
    delivered_count: 508,
    read_count: 410,
    replied_count: 142,
    message_template: "Greetings. As an early partner, your team is invited to test our autonomous CRM and Click-to-Pay checkout features today.",
    scheduled_at: null,
    completed_at: new Date(Date.now() - 86400000 * 6).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 6).toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "camp-seed-3",
    user_id: "system",
    name: "Autonomous Workflows Masterclass",
    channel: "email",
    audience_segment: "all",
    status: "scheduled",
    target_count: 1200,
    sent_count: 1200,
    delivered_count: 1180,
    read_count: 650,
    replied_count: 210,
    message_template: "Join J10 engineering leadership for a direct breakdown of multi-channel autonomous agents driving enterprise revenue in 2026.",
    scheduled_at: new Date(Date.now() + 86400000 * 2).toISOString(),
    completed_at: null,
    created_at: new Date(Date.now() - 86400000 * 1).toISOString(),
    updated_at: new Date().toISOString(),
  },
];

