import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/auth";
import { readBridgeState } from "@/lib/whatsapp/web-session-store.mjs";
import { getActiveWorkspaceContext } from "@/lib/workspaces/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await getActiveWorkspaceContext();
    if (!context) {
      return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
    }

    if (!["owner", "admin"].includes(context.membership.role)) {
      return NextResponse.json({ success: false, error: "Forbidden." }, { status: 403 });
    }

    const state = await readBridgeState(createAdminSupabaseClient(), context.workspace.id);
    if (!state) {
      return NextResponse.json({
        success: true,
        status: "initializing",
        qrSvg: null,
        connected: false,
        message: "The WhatsApp pilot bridge is not running for this workspace.",
      });
    }

    return NextResponse.json({
      success: true,
      status: state.status,
      qrSvg: state.qrSvg,
      connected: Boolean(state.connected),
      user: state.user || null,
      updatedAt: state.updatedAt,
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to read WhatsApp bridge state." },
      { status: 500 }
    );
  }
}
