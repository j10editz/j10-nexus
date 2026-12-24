import { NextRequest, NextResponse } from "next/server";
import { requireApiWorkspaceContext } from "@/lib/workspaces/server";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/auth";
import { reconstructFounderSubscriptionSchedule } from "@/lib/billing/subscription-schedule";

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

    if (!sub.cancel_at_period_end && sub.status === "active") {
      return NextResponse.json(
        { success: true, message: "Subscription is already active.", status: "active" }
      );
    }

    // Only a scheduled cancellation can be undone; an ended plan needs a new checkout.
    const isScheduled = sub.cancel_at_period_end || sub.status === "canceled_at_period_end";
    const status = sub.status === "canceled_at_period_end" ? "active" : sub.status;
    if (!isScheduled || sub.status === "canceled" || !sub.stripe_subscription_id) {
      return NextResponse.json(
        { success: false, error: "This subscription has ended. Subscribe again from Settings, Billing." },
        { status: 400 }
      );
    }

    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey?.startsWith("sk_")) {
      return NextResponse.json(
        { success: false, error: "Billing is not available right now. Your subscription was not changed." },
        { status: 503 }
      );
    }

    const admin = createAdminSupabaseClient();
    let updatedSub: { schedule?: string | null } | null = null;
    try {
      const res = await fetch(`https://api.stripe.com/v1/subscriptions/${sub.stripe_subscription_id}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ cancel_at_period_end: "false" }).toString(),
      });
      const result = await res.json().catch(() => null);
      if (res.ok && result?.cancel_at_period_end === false && !result.cancel_at) updatedSub = result;
      else console.error("Stripe refused the reactivation:", res.status, result?.error?.code);
    } catch (stripeErr) {
      console.error("Stripe could not be reached for a reactivation:", stripeErr);
    }
    if (!updatedSub) {
      return NextResponse.json(
        {
          success: false,
          error: "Your subscription was not reactivated because Stripe did not confirm it. Try again, or use Manage billing.",
        },
        { status: 502 }
      );
    }

    if (sub.plan_id === "founders3" && !updatedSub.schedule) {
      try {
        await reconstructFounderSubscriptionSchedule({
          supabase: admin,
          workspaceId: wsId,
          stripeSubscriptionId: sub.stripe_subscription_id,
          secretKey,
        });
      } catch (scheduleErr) {
        console.error("Founder price schedule could not be rebuilt:", scheduleErr);
      }
    }

    // Members can only read subscriptions, so the server records the confirmed change.
    const { error: updateErr } = await admin
      .from("workspace_subscriptions")
      .update({
        status,
        cancel_at_period_end: false,
        updated_at: new Date().toISOString(),
      })
      .eq("workspace_id", wsId);

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: "Failed to update reactivation status in database." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Subscription successfully reactivated. Your monthly plan will continue without interruption.",
      status,
      cancelAtPeriodEnd: false,
    });
  } catch (err: any) {
    console.error("Subscription reactivation error:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to reactivate subscription." },
      { status: 500 }
    );
  }
}
