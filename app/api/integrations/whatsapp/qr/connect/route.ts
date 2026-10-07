import { NextResponse } from "next/server";
import { getActiveWorkspaceContext } from "@/lib/workspaces/server";
import { createAdminSupabaseClient } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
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

    const body = (await request.json().catch(() => ({}))) as {
      sessionId?: string;
      phoneNumber?: string;
    };

    const adminSupabase = createAdminSupabaseClient();
    const workspaceId = context.workspace.id;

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
        sessionId: body.sessionId || `j10_qr_${Date.now()}`,
        displayPhoneNumber: body.phoneNumber || "Linked via QR Code",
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
      message: "WhatsApp linked successfully via QR Code. J10 AI Receptionist is now active.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: "Failed to complete WhatsApp QR linking." },
      { status: 500 }
    );
  }
}
