import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/auth";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";
import { BillingRequiredError } from "@/lib/billing/entitlements";
import { AI_EMPLOYEE_COLUMNS, createAiEmployee } from "@/lib/workforce/ai-employees";

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

export async function GET() {
  const auth = await requireApiWorkspaceContext("viewer");
  if (auth.error) return auth.error;

  const { data, error } = await createServerSupabaseClient()
    .from("employees")
    .select(AI_EMPLOYEE_COLUMNS)
    .eq("workspace_id", auth.context.workspace.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("AI employees load error:", error);
    return NextResponse.json({ success: false, error: "Could not load AI employees." }, { status: 500 });
  }
  return NextResponse.json({
    success: true,
    workspaceId: auth.context.workspace.id,
    employees: data,
  });
}

export async function POST(request: Request) {
  const auth = await requireApiWorkspaceContext("manager");
  if (auth.error) return auth.error;

  const body = await request.json().catch(() => ({}));
  const name = text(body.name, 120);
  const role = text(body.role, 120);
  if (!name || !role) {
    return NextResponse.json({ success: false, error: "Name and role are required." }, { status: 400 });
  }

  try {
    const employee = await createAiEmployee(createServerSupabaseClient(), {
      workspaceId: auth.context.workspace.id,
      userId: auth.context.user.id,
      name,
      role,
      department: text(body.department, 80) || "General",
      model: text(body.model, 80) || null,
    });
    return NextResponse.json({ success: true, employee }, { status: 201 });
  } catch (error) {
    if (error instanceof BillingRequiredError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error("AI employee create error:", error);
    return NextResponse.json({ success: false, error: "Could not create the AI employee." }, { status: 500 });
  }
}
