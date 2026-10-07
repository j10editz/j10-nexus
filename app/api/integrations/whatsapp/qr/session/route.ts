import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { getActiveWorkspaceContext } from "@/lib/workspaces/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = await getActiveWorkspaceContext();
    if (!context) {
      return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 });
    }

    const stateFilePath = path.join(process.cwd(), "baileys_auth_info", "qr_state.json");
    if (!fs.existsSync(stateFilePath)) {
      return NextResponse.json({
        success: true,
        status: "initializing",
        qrSvg: null,
        connected: false,
        message: "WhatsApp bridge is starting up...",
      });
    }

    const raw = fs.readFileSync(stateFilePath, "utf8");
    const state = JSON.parse(raw);

    return NextResponse.json({
      success: true,
      status: state.status,
      qrSvg: state.qrSvg,
      connected: Boolean(state.connected),
      user: state.user || null,
      updatedAt: state.updatedAt,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: "Failed to read WhatsApp bridge state." },
      { status: 500 }
    );
  }
}
