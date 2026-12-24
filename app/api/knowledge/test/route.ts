import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/auth";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";
import { simulateKnowledgeGrounding } from "@/lib/knowledge/service";

export async function POST(request: Request) {
  try {
    const auth = await requireApiWorkspaceContext("agent");
    if (auth.error) return auth.error;
    const supabase = createServerSupabaseClient();

    const body = await request.json();
    const question = typeof body.question === "string" ? body.question.trim() : "";

    if (!question) {
      return NextResponse.json(
        { success: false, error: "Question is required for grounding simulation." },
        { status: 400 }
      );
    }

    const result = await simulateKnowledgeGrounding(supabase, auth.context.workspace.id, question);

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error("Knowledge grounding simulation error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "J10 NEXUS could not simulate knowledge grounding.",
      },
      { status: 500 }
    );
  }
}
