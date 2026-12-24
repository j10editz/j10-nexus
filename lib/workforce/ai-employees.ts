import type { SupabaseClient } from "@supabase/supabase-js";
import { assertWorkspaceAiEmployeeLimit } from "@/lib/billing/entitlements";

export const AI_EMPLOYEE_COLUMNS =
  "id, name, role, department, status, tasks_completed, revenue_generated, last_active, avatar, model, created_at";

export async function createAiEmployee(
  supabase: SupabaseClient,
  input: {
    workspaceId: string;
    userId: string;
    name: string;
    role: string;
    department: string;
    model?: string | null;
  }
) {
  await assertWorkspaceAiEmployeeLimit(supabase, input.workspaceId);

  const { data, error } = await supabase
    .from("employees")
    .insert({
      workspace_id: input.workspaceId,
      user_id: input.userId,
      name: input.name,
      role: input.role,
      department: input.department,
      model: input.model ?? null,
      status: "Running",
      avatar: input.name.replace(/^AI /, "").charAt(0).toUpperCase(),
    })
    .select(AI_EMPLOYEE_COLUMNS)
    .single();

  if (error) throw error;
  return data;
}
