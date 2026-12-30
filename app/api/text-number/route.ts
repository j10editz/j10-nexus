import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/auth";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { readNumberDetails } from "@/lib/sms/number-request";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";

export async function GET() {
  const auth = await requireApiWorkspaceContext("viewer");
  if (auth.error) return auth.error;
  const { data, error } = await createAdminSupabaseClient()
    .from("text_number_requests").select("status").eq("workspace_id", auth.context.workspace.id).maybeSingle();
  // The page also lists other connections, so a problem here only hides this status.
  if (error) console.error("GET /api/text-number error:", error.message);
  return NextResponse.json({ success: true, status: data?.status ?? null });
}

export async function POST(request: Request) {
  const auth = await requireApiWorkspaceContext("admin");
  if (auth.error) return auth.error;
  const { workspace, user } = auth.context;
  const read = readNumberDetails(await request.json().catch(() => null));
  if ("error" in read) return NextResponse.json({ success: false, error: read.error }, { status: 400 });

  const admin = createAdminSupabaseClient();
  const failed = () => NextResponse.json({ success: false, error: "That did not save. Try again." }, { status: 500 });
  const { data: current, error: readError } = await admin.from("text_number_requests").select("status").eq("workspace_id", workspace.id).maybeSingle();
  if (readError) {
    console.error("POST /api/text-number error:", readError.message);
    return failed();
  }
  if (current && current.status !== "requested") {
    return NextResponse.json({ success: false, error: "Your details are already with the phone carriers. Contact us to change them." }, { status: 409 });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from("text_number_requests").upsert(
    { workspace_id: workspace.id, details: read.details, requested_by: user.id, requested_at: now, updated_at: now },
    { onConflict: "workspace_id" },
  );
  if (error) {
    console.error("POST /api/text-number error:", error.message);
    return failed();
  }

  // Tells the J10 team. The request is saved and listed even when this does not go out.
  const { data: hq } = await admin.from("workspaces").select("id").eq("workspace_type", "agency_master").limit(1).maybeSingle();
  if (hq) {
    await alertWorkspaceOwners(admin, {
      workspaceId: hq.id, type: "billing", title: "A business wants its text number",
      message: `${workspace.name} sent its details. Buy the number only after the plan is paid.`,
      href: "/dashboard/settings/text-numbers", dedupeKey: `text-number:${workspace.id}`,
    });
  }
  return NextResponse.json({ success: true, status: "requested" });
}
