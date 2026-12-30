import { NextResponse } from "next/server";
import { createAdminSupabaseClient, getCurrentUser } from "@/lib/auth";
import { getUserPlatformRole } from "@/lib/workspaces/server";

/** Every business's request, so only the founder of J10 may open this. */
async function isFounder() {
  const user = await getCurrentUser();
  return Boolean(user && (await getUserPlatformRole(user.id)) === "platform_founder");
}
const hidden = () => NextResponse.json({ success: false, error: "Not found." }, { status: 404 });

export async function GET() {
  if (!(await isFounder())) return hidden();
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("text_number_requests").select("workspace_id, status, details, requested_at, workspaces(name)").order("requested_at", { ascending: false }).limit(200);
  const ids = (data ?? []).map((row) => row.workspace_id);
  const { data: plans, error: planError } = ids.length
    ? await admin.from("workspace_subscriptions").select("workspace_id").in("workspace_id", ids).eq("provenance", "stripe").eq("status", "active")
    : { data: [], error: null };
  if (error || planError) {
    console.error("GET /api/text-number/requests error:", (error ?? planError)?.message);
    return NextResponse.json({ success: false, error: "The list did not load. Try again." }, { status: 500 });
  }
  const paid = new Set((plans ?? []).map((plan) => plan.workspace_id));
  return NextResponse.json({ success: true, requests: data!.map((row) => ({ ...row, paid: paid.has(row.workspace_id) })) });
}

export async function PATCH(request: Request) {
  if (!(await isFounder())) return hidden();
  const { workspaceId, status } = await request.json().catch(() => ({}));
  if (typeof workspaceId !== "string" || !["requested", "waiting", "approved"].includes(status)) {
    return NextResponse.json({ success: false, error: "Choose a status." }, { status: 400 });
  }
  const { data, error } = await createAdminSupabaseClient()
    .from("text_number_requests").update({ status, updated_at: new Date().toISOString() }).eq("workspace_id", workspaceId).select("workspace_id");
  if (error || !data?.length) return NextResponse.json({ success: false, error: "That did not save. Try again." }, { status: 500 });
  return NextResponse.json({ success: true });
}
