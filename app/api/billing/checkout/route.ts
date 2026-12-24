import { NextRequest, NextResponse } from "next/server";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";
import { createServerSupabaseClient } from "@/lib/auth";
import { createWorkspaceSubscriptionCheckout } from "@/lib/billing/checkout";
import { getPlanById, isSellablePlan, type PlanId } from "@/lib/billing/plans";
import { getSafeRedirectUrl } from "@/lib/auth/redirect";

export async function POST(request: NextRequest) {
  try {
    const { context, error } = await requireApiWorkspaceContext("admin");
    if (error) {
      return error;
    }

    const body = await request.json().catch(() => ({}));
    const rawPlanId = String(body.planId || "").toLowerCase();

    if (!isSellablePlan(rawPlanId)) {
      return NextResponse.json(
        { success: false, error: "Invalid planId. J10 Front Desk (growth) is the only plan on sale." },
        { status: 400 }
      );
    }

    const planId = rawPlanId as PlanId;
    const interval = "month";
    // Stripe may only send people back to this site.
    const returnUrl = (path: unknown) =>
      typeof path === "string" && path.startsWith("/")
        ? new URL(getSafeRedirectUrl(path, "/dashboard/settings/billing"), request.nextUrl.origin).toString()
        : undefined;
    const supabase = createServerSupabaseClient();

    // Authoritative server-side pricing resolution only — never accept arbitrary amounts or Price IDs from the browser
    const checkoutResult = await createWorkspaceSubscriptionCheckout(supabase, {
      workspaceId: context.workspace.id,
      planId,
      interval,
      customerEmail: context.user.email,
      actorUserId: context.user.id,
      successUrl: returnUrl(body.successUrl),
      cancelUrl: returnUrl(body.cancelUrl),
    });

    return NextResponse.json({
      success: true,
      checkoutUrl: checkoutResult.checkoutUrl,
      sessionId: checkoutResult.sessionId,
      plan: getPlanById(planId),
      interval,
      mode: checkoutResult.mode,
      providerMode: checkoutResult.providerMode,
    });
  } catch (error: any) {
    console.error("[Subscription Checkout Error]:", error);
    const rawMessage = typeof error?.message === "string" ? error.message : "";
    const isDbOrSchemaLeak =
      /relation|constraint|column|violates|not-null|pgrst|pg_|syntax error|table/i.test(rawMessage);

    const isClientError =
      rawMessage.includes("require a custom quote") ||
      rawMessage.includes("invite-only") ||
      rawMessage.includes("already active") ||
      rawMessage.includes("Invalid") ||
      rawMessage.includes("reservation");

    const safeMessage =
      isDbOrSchemaLeak || !rawMessage
        ? "Unable to initialize checkout session. Please try again in a few moments."
        : rawMessage;

    return NextResponse.json(
      { success: false, error: safeMessage },
      { status: isClientError ? 400 : 500 }
    );
  }
}
