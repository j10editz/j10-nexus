import { NextResponse } from "next/server";
import { getActiveWorkspaceContext } from "@/lib/workspaces/server";
import { createAdminSupabaseClient } from "@/lib/auth";
import { readBridgeState } from "@/lib/whatsapp/web-session-store.mjs";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const context = await getActiveWorkspaceContext();
    if (!context) {
      return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
    }

    if (!["owner", "admin"].includes(context.membership.role)) {
      return NextResponse.json(
        { success: false, error: "Only workspace owners and admins can link WhatsApp." },
        { status: 403 }
      );
    }


    const adminSupabase = createAdminSupabaseClient();
    const workspaceId = context.workspace.id;

    const bridge = await readBridgeState(adminSupabase, workspaceId);
    if (!bridge?.connected) {
      return NextResponse.json(
        { success: false, error: "WhatsApp has not confirmed the scan yet." },
        { status: 409 }
      );
    }

    // Check if an existing whatsapp integration exists
    const { data: existing } = await adminSupabase
      .from("integrations")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("provider", "whatsapp")
      .maybeSingle();

    const integrationPayload = {
      workspace_id: workspaceId,
      provider: "whatsapp",
      status: "connected",
      public_configuration: {
        transport: "qr_bridge",
        deviceLinked: true,
        sessionName: "WhatsApp Web Multi-Device",
        displayPhoneNumber: bridge.user?.phone ?? null,
        connectedAt: new Date().toISOString(),
      },
      metadata: {
        method: "qr_bridge",
        linked_by: context.user.id,
        linked_at: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    };

    if (existing?.id) {
      const { error: updateError } = await adminSupabase
        .from("integrations")
        .update(integrationPayload)
        .eq("id", existing.id);

      if (updateError) {
        return NextResponse.json(
          { success: false, error: updateError.message },
          { status: 500 }
        );
      }
    } else {
      const { error: insertError } = await adminSupabase
        .from("integrations")
        .insert({
          ...integrationPayload,
          user_id: context.user.id,
          created_at: new Date().toISOString(),
        });

      if (insertError) {
        return NextResponse.json(
          { success: false, error: insertError.message },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      status: "connected",
      message: "WhatsApp Web linked (pilot).",
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to complete WhatsApp QR linking." },
      { status: 500 }
    );
  }
}
