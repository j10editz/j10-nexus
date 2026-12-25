"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import J10Buddy from "@/components/brand/J10Buddy";
import { useSearchParams } from "next/navigation";
import { Check } from "lucide-react";

import CountUp from "@/components/dashboard/CountUp";
import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import s from "./billing.module.css";

interface SubscriptionData {
  id: string | null;
  workspaceId: string;
  planId: string;
  planName: string;
  status: string;
  stripeStatus: string;
  entitlementState: string;
  billingHoldReason: string;
  monthlyMessageLimit: number;
  messagesUsed: number;
  usagePercent: number;
  seatsQuota: number;
  seatsUsed: number;
  channelsQuota: number;
  channelsUsed: number;
  aiConversationsQuota: number;
  aiConversationsUsed: number | null;
  soldByMessage?: boolean;
  smsSegmentsQuota?: number | null;
  smsSegmentsUsed?: number | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  gracePeriodEnd: string | null;
  daysRemaining: number;
  trialStart: string | null;
  trialEnd: string | null;
  trialActive: boolean;
  trialDaysRemaining: number;
  hasUsedTrial: boolean;
  dunningStatus: string;
  dunningAttemptCount: number;
  lastDunningAt: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripePriceId: string | null;
  founderCycleCount?: number;
  founderCycleTarget?: number;
  founderStartDate?: string | null;
  expectedTransitionDate?: string | null;
  priceTransitionStatus?: string;
}

interface PlanDefinition {
  id: string;
  name: string;
  price: number;
  standardPrice?: number;
  introductoryCycleDuration?: number;
  interval: string;
  description: string;
  messageLimit: number;
  seatsAllowed?: number;
  connectedChannelsAllowed?: number;
  features: string[];
  badge?: string;
  popular?: boolean;
}

interface Offer {
  setup: number;
  monthly: number;
  founding: boolean;
  seatsLeft: number;
}

/** The renewal terms, always shown right above a button that leads to payment. */
function RenewalTerms({ dueToday, monthly, children }: { dueToday: number; monthly: number; children: ReactNode }) {
  return (
    <p className={s.terms}>
      <strong>Due today: ${dueToday}</strong> ({children}).{" "}
      <strong>Then ${monthly} is charged automatically every month until you cancel.</strong>{" "}
      Cancel anytime in Settings, Billing. You keep access until the end of the month you paid for. By subscribing you agree to
      the <Link href="/terms" target="_blank">Terms</Link>.
    </p>
  );
}

export default function BillingPage() {
  const searchParams = useSearchParams();
  const [subscription, setSubscription] = useState<SubscriptionData | null>(null);
  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [upgradingId, setUpgradingId] = useState<string | null>(null);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [cancelingSub, setCancelingSub] = useState(false);
  const [reactivatingSub, setReactivatingSub] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [checkingPortalReturn, setCheckingPortalReturn] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function loadBillingData(refresh = false) {
    try {
      setLoading(true);
      const subUrl = refresh ? "/api/billing/subscription?refresh=true" : "/api/billing/subscription";
      const subRes = await fetch(subUrl);
      const subData = await subRes.json();
      if (!subData.success) throw new Error("subscription");
      setSubscription(subData.subscription);
      setPlans(subData.plans || []);
      setOffer(subData.offer || null);
      setLoadFailed(false);
    } catch (err) {
      console.error("Failed to load billing:", err);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const isPortalReturn = searchParams.get("portal_return") === "true";
    if (isPortalReturn) {
      setCheckingPortalReturn(true);
      loadBillingData(true).finally(() => {
        setCheckingPortalReturn(false);
      });
    } else {
      loadBillingData();
    }
  }, [searchParams]);

  // Pressing Back from Stripe can restore this page as it was left, with the button still busy.
  useEffect(() => {
    const ready = () => setUpgradingId(null);
    window.addEventListener("pageshow", ready);
    return () => window.removeEventListener("pageshow", ready);
  }, []);

  async function handleCheckout(planId: string) {
    setUpgradingId(planId);
    setStatusMessage(null);

    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json();

      if (data.success && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        setStatusMessage({
          type: "error",
          text: data.error || data.message || "The payment page could not be opened. Try again.",
        });
        setUpgradingId(null);
      }
    } catch {
      setStatusMessage({ type: "error", text: "The payment page could not be opened. Check your internet and try again." });
      setUpgradingId(null);
    }
  }

  async function handleCancelSubscription() {
    try {
      setCancelingSub(true);
      setStatusMessage(null);

      const res = await fetch("/api/billing/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "User requested period end cancellation via dashboard." }),
      });
      const data = await res.json();

      if (data.success) {
        setStatusMessage({
          type: "success",
          text: data.message || "Your plan is cancelled. It keeps working until the end of the month you paid for.",
        });
        await loadBillingData();
      } else {
        setStatusMessage({ type: "error", text: data.error || "Failed to cancel subscription." });
      }
    } catch {
      setStatusMessage({ type: "error", text: "Your plan was not cancelled. Check your internet and try again." });
    } finally {
      setCancelingSub(false);
      setShowCancelModal(false);
    }
  }

  async function handleReactivateSubscription() {
    try {
      setReactivatingSub(true);
      setStatusMessage(null);

      const res = await fetch("/api/billing/reactivate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();

      if (data.success) {
        setStatusMessage({
          type: "success",
          text: "Your subscription will continue without interruption.",
        });
        await loadBillingData(true);
      } else {
        setStatusMessage({ type: "error", text: data.error || "Failed to reactivate subscription." });
      }
    } catch {
      setStatusMessage({ type: "error", text: "That did not save. Check your internet and try again." });
    } finally {
      setReactivatingSub(false);
    }
  }

  async function handleOpenPortal() {
    try {
      setOpeningPortal(true);
      setStatusMessage(null);

      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();

      if (data.success && data.url) {
        window.location.href = data.url;
      } else {
        setStatusMessage({ type: "error", text: data.error || "The billing page could not be opened. Try again." });
      }
    } catch {
      setStatusMessage({ type: "error", text: "The billing page could not be opened. Try again." });
    } finally {
      setOpeningPortal(false);
    }
  }

  const isFounders3 = subscription?.planId === "founders3";
  const isPastDue = subscription?.status === "past_due";
  const isCanceledAtPeriodEnd = Boolean(
    subscription?.cancelAtPeriodEnd || subscription?.status === "canceled_at_period_end"
  );
  const isCanceled = subscription?.status === "canceled";
  const isActive = subscription?.status === "active";
  const hasPaidPlan = Boolean(subscription?.stripeSubscriptionId) && !isCanceled;
  // The private offer is closed to new customers, so only businesses already on it see it.
  const showFounders3 = isFounders3 && !isCanceled;
  const plan = plans[0];

  const formattedPeriodEnd = subscription?.currentPeriodEnd
    ? new Date(subscription.currentPeriodEnd).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "the end of your billing cycle";

  const limit = subscription?.aiConversationsQuota ?? 0;
  const used = subscription?.aiConversationsUsed || 0;
  const usagePercent = limit > 0 ? Math.round((used / limit) * 100) : 0;
  const texts = subscription?.smsSegmentsUsed ?? 0;
  const textLimit = subscription?.smsSegmentsQuota ?? 0;
  const textPercent = textLimit > 0 ? Math.round((texts / textLimit) * 100) : 0;
  const things = subscription?.soldByMessage ? "messages" : usagePercent >= textPercent ? "AI conversations" : "text segments";
  const mostUsed = Math.max(usagePercent, textPercent);
  const seatsLimit = subscription?.seatsQuota ?? 0;
  const seatsUsed = subscription?.seatsUsed || 1;

  const planLabel = isFounders3 ? "Founder’s 3" : subscription?.trialActive && !hasPaidPlan ? "Free trial" : hasPaidPlan || isActive ? subscription?.planName : "No plan";
  const planState = isCanceledAtPeriodEnd ? "Cancellation scheduled" : isPastDue ? "Payment failed" : hasPaidPlan || isActive ? "Active" : subscription?.trialActive ? "No card needed yet" : "Choose a plan below";
  const dateLabel = isCanceledAtPeriodEnd ? "Access ends" : hasPaidPlan ? "Next payment" : subscription?.trialActive ? "Trial ends" : "Month ends";

  const portalButton = (label: string) => (
    <button type="button" className={ui.plain} onClick={handleOpenPortal} disabled={openingPortal}>{openingPortal ? "Opening…" : label}</button>
  );
  const keepButton = (
    <button type="button" className="j10-gold-button" onClick={handleReactivateSubscription} disabled={reactivatingSub}>{reactivatingSub ? "Saving…" : "Keep my subscription"}</button>
  );
  const cancelButton = (
    <button type="button" className={s.cancel} onClick={() => setShowCancelModal(true)}>Cancel subscription</button>
  );

  if (loading && !subscription) {
    return (
      <div className={ui.page}>
        <header className={ui.head}><div><h1>Billing</h1><p>{checkingPortalReturn ? "Checking billing status…" : "Your plan and what you have used."}</p></div></header>
        <div className={s.wait} aria-hidden="true">{[0, 1, 2].map((item) => <div key={item} className={ui.skeleton} />)}</div>
      </div>
    );
  }

  if (loadFailed && !subscription) {
    return (
      <div className={ui.page}>
        <header className={ui.head}><div><h1>Billing</h1></div></header>
        <div className={`${ui.panel} ${ui.empty} ${s.wait}`}>
          <h2>Your plan did not load</h2>
          <p>Nothing changed and nothing was charged. Check your internet and try again.</p>
          <button type="button" className={ui.plain} onClick={() => void loadBillingData()}>Try again</button>
        </div>
      </div>
    );
  }

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Billing</h1>
          <p>Your plan and what you have used.</p>
        </div>
        {subscription?.stripeCustomerId && portalButton("Card and invoices")}
      </header>

      {checkingPortalReturn && <p className={ui.note} role="status">Checking billing status…</p>}
      {statusMessage && <p ref={(note) => note?.scrollIntoView({ block: "nearest" })} className={statusMessage.type === "success" ? ui.good : ui.error} role={statusMessage.type === "success" ? "status" : "alert"}>{statusMessage.text}</p>}

      {isPastDue && (
        <section className={s.notice} data-tone="bad">
          <div>
            <h2>Your last payment failed</h2>
            <p>Update your card within 7 days and nothing changes. After that J10 stops answering. Your customers and messages stay safe.</p>
          </div>
          {portalButton("Update card")}
        </section>
      )}

      {isCanceledAtPeriodEnd && (
        <section className={s.notice}>
          <div>
            <h2>Cancellation scheduled</h2>
            <p>Your plan remains active until {formattedPeriodEnd}. You will not be charged again unless you reactivate.</p>
          </div>
          <div className={s.buttons}>{portalButton("Manage billing")}{keepButton}</div>
        </section>
      )}

      {mostUsed >= 80 && (
        <section className={s.notice}>
          <div>
            <h2>{mostUsed >= 100 ? `J10 has used all its ${things} this month` : `J10 has used ${mostUsed}% of its ${things} this month`}</h2>
            <p>{mostUsed >= 100 ? "New messages still arrive in your inbox, for you to answer." : "When they run out, new messages still arrive in your inbox, for you to answer."}</p>
          </div>
        </section>
      )}

      <div className={`${ui.stats} ${s.stats}`}>
        <div><span>Plan</span><strong>{planLabel}</strong><small>{planState}</small></div>
        <div>
          <span>{subscription?.soldByMessage ? "Automated messages" : "AI conversations"}</span>
          <strong><CountUp value={used} format={(value) => value.toLocaleString("en-US")} /></strong>
          <small>{limit > 0 ? `of ${limit.toLocaleString("en-US")} this month` : "Comes with a plan"}</small>
          <i className={s.bar} data-full={usagePercent >= 100 || undefined}><b style={{ width: `${Math.min(100, usagePercent)}%` }} /></i>
        </div>
        {textLimit > 0 ? (
          <div>
            <span>Text segments</span>
            <strong><CountUp value={texts} format={(value) => value.toLocaleString("en-US")} /></strong>
            <small>of {textLimit.toLocaleString("en-US")} this month</small>
            <i className={s.bar} data-full={textPercent >= 100 || undefined}><b style={{ width: `${Math.min(100, textPercent)}%` }} /></i>
          </div>
        ) : <div><span>Team</span><strong>{seatsUsed}</strong><small>{seatsLimit > 0 ? `of ${seatsLimit} people` : seatsUsed === 1 ? "person" : "people"}</small></div>}
        <div>
          <span>{dateLabel}</span>
          <strong>{subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "–"}</strong>
          <small>{subscription?.currentPeriodEnd ? `${subscription.daysRemaining} days left` : "No date yet"}</small>
        </div>
      </div>

      {!showFounders3 && plan && offer && (
        <section className={`${ui.panel} ${s.offer}`}>
          <div className={s.price}>
            <J10Buddy mood={hasPaidPlan ? "celebrate" : "wave"} size={104} />
            <h2>{plan.name}</h2>
            {hasPaidPlan ? (
              <>
                <p>You&apos;re on this plan. Thank you.</p>
                {isActive && !isCanceledAtPeriodEnd && cancelButton}
              </>
            ) : (
              <>
                <p className={s.amount}>${offer.monthly}<span> a month</span></p>
                <p>+ ${offer.setup} once. We set it up for you.</p>
                {offer.founding && <p className={s.seats}>Founding price: {offer.seatsLeft} of 5 places left</p>}
                <RenewalTerms dueToday={offer.setup + offer.monthly} monthly={offer.monthly}>
                  {`$${offer.setup} setup + $${offer.monthly} for the first month`}
                </RenewalTerms>
                <button type="button" onClick={() => handleCheckout(plan.id)} disabled={upgradingId !== null} className="j10-gold-button">
                  {upgradingId ? "Opening secure checkout…" : "Subscribe and pay"}
                </button>
              </>
            )}
          </div>
          <ul>{plan.features.map((feature) => <li key={feature}><Check size={17} />{feature}</li>)}</ul>
        </section>
      )}

      {showFounders3 && (
        <section className={`${ui.panel} ${s.founder}`}>
          <J10Buddy mood="celebrate" size={92} />
          <div>
            <h2>You are on Founder’s 3. Thank you.</h2>
            <p>
              Paid month {subscription?.founderCycleCount ?? 1} of {subscription?.founderCycleTarget ?? 12} at your founder price.
              {subscription?.expectedTransitionDate && subscription.priceTransitionStatus !== "transitioned" && ` The standard price starts on ${new Date(subscription.expectedTransitionDate).toLocaleDateString()}.`}
              {" "}Your exact price is in Card and invoices.
            </p>
            {isActive && !isCanceledAtPeriodEnd && cancelButton}
          </div>
        </section>
      )}

      <p className={s.foot}>Payments are handled by Stripe. J10 never sees your card number.</p>

      {showCancelModal && (
        <Sheet title="Cancel your subscription?" onClose={() => setShowCancelModal(false)}>
          <p className={s.text}>J10 keeps working until {formattedPeriodEnd}. Then it stops answering your customers. Your customers and messages stay saved, and you can change your mind any time before that date.</p>
          <div className={ui.sheetFoot}>
            <button type="button" className={ui.plain} onClick={() => setShowCancelModal(false)}>Keep it</button>
            <button type="button" className={`${ui.plain} ${ui.danger}`} onClick={handleCancelSubscription} disabled={cancelingSub}>{cancelingSub ? "Cancelling…" : "Cancel subscription"}</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
