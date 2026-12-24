import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/auth";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";
import { BroadcastError, describeBroadcast, runCampaign } from "@/lib/marketing/broadcast";
import { stripEmojis } from "@/lib/marketing/service";

export const maxDuration = 60;

const CHANNELS = ["whatsapp", "sms", "email", "social"];
const SEGMENTS = ["all", "leads", "prospects", "customers"];

export async function POST(req: Request) {
  try {
    const auth = await requireApiWorkspaceContext("manager");
    if (auth.error) return auth.error;
    const workspaceId = auth.context.workspace.id;
    const supabase = createServerSupabaseClient();

    const body = await req.json().catch(() => ({}));
    let campaignId = typeof body.campaignId === "string" ? body.campaignId : null;

    if (!campaignId) {
      const { name = "Instant Broadcast", channel = "whatsapp", segment = "leads", messageTemplate } = body;
      if (typeof messageTemplate !== "string" || !messageTemplate.trim()) {
        return NextResponse.json(
          { success: false, error: "Broadcast message template cannot be empty." },
          { status: 400 },
        );
      }
      if (!CHANNELS.includes(channel) || !SEGMENTS.includes(segment)) {
        return NextResponse.json({ success: false, error: "Unknown channel or audience." }, { status: 400 });
      }

      const { data, error } = await supabase
        .from("marketing_campaigns")
        .insert({
          workspace_id: workspaceId,
          user_id: auth.context.user.id,
          name: stripEmojis(String(name)),
          channel,
          audience_segment: segment,
          status: "draft",
          message_template: stripEmojis(messageTemplate),
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      campaignId = data.id as string;
    }

    const { campaign, result } = await runCampaign(supabase, { workspaceId, campaignId });
    const message = describeBroadcast(result);

    if (result.sent === 0) {
      return NextResponse.json(
        { success: false, error: `No messages were sent. ${message}`, campaign, metrics: result },
        { status: 409 },
      );
    }
    return NextResponse.json({ success: true, message, campaign, metrics: result });
  } catch (error) {
    if (error instanceof BroadcastError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 409 });
    }
    console.error("Marketing broadcast error:", error);
    return NextResponse.json(
      { success: false, error: "Internal error executing marketing broadcast." },
      { status: 500 },
    );
  }
}
