import { NextRequest, NextResponse } from "next/server";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const { context, error } = await requireApiWorkspaceContext("admin");
    if (error) {
      return error;
    }

    const supabase = createServerSupabaseClient();
    const wsId = context.workspace.id;

    // 1. Fetch current subscription
    const { data: sub, error: subErr } = await supabase
      .from("workspace_subscriptions")
      .select("*")
      .eq("workspace_id", wsId)
      .maybeSingle();

    if (subErr || !sub) {
      return NextResponse.json(
        { success: false, error: "No active subscription found for this workspace." },
        { status: 404 }
      );
    }

    if (sub.status === "canceled") {
      return NextResponse.json(
        { success: false, error: "Subscription is already canceled." },
        { status: 400 }
      );
    }

    if (!sub.stripe_subscription_id) {
      return NextResponse.json(
        { success: false, error: "This workspace has no paid subscription to cancel." },
        { status: 400 }
      );
    }

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey?.startsWith("sk_")) {
      return NextResponse.json(
        { success: false, error: "Billing is not available right now. Your subscription was not canceled." },
        { status: 503 }
      );
    }

    // Stripe charges the card, so nothing is canceled until Stripe says so.
    let accepted = false;
    try {
      const res = await fetch(`https://api.stripe.com/v1/subscriptions/${sub.stripe_subscription_id}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ cancel_at_period_end: "true" }).toString(),
      });
      const result = await res.json().catch(() => null);
      accepted = res.ok && (result?.cancel_at_period_end === true || Boolean(result?.cancel_at));
      if (!accepted) console.error("Stripe refused the cancellation:", res.status, result?.error?.code);
    } catch (stripeErr) {
      console.error("Stripe could not be reached for a cancellation:", stripeErr);
    }
    if (!accepted) {
      return NextResponse.json(
        {
          success: false,
          error: "Your subscription was not canceled because Stripe did not confirm it. Try again, or use Manage billing.",
        },
        { status: 502 }
      );
    }

    // Members can only read subscriptions, so the server records the confirmed change.
    const { error: updateErr } = await createAdminSupabaseClient()
      .from("workspace_subscriptions")
      .update({
        cancel_at_period_end: true,
        updated_at: new Date().toISOString(),
      })
      .eq("workspace_id", wsId);

    if (updateErr) {
      return NextResponse.json(
        {
          success: false,
          error: "Stripe accepted your cancellation, but this page could not be updated yet. You will not be charged again.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Subscription scheduled to cancel at end of billing period on ${new Date(sub.current_period_end).toLocaleDateString()}. Access continues until then.`,
      status: sub.status,
      stripeStatus: sub.stripe_status,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: sub.current_period_end,
    });
  } catch (err: any) {
    console.error("Subscription cancellation error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to schedule subscription cancellation." },
      { status: 500 }
    );
  }
}
