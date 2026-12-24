"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import f from "./feed.module.css";
import ui from "./ui.module.css";

type Subscription = { planName: string; status: string; trialActive: boolean; monthlyMessageLimit: number; messagesUsed: number };

/** The workspace's real plan and message use. */
export default function PlanUsageCard() {
  const [plan, setPlan] = useState<Subscription | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/billing/subscription")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data.subscription) throw new Error();
        setPlan(data.subscription);
      })
      .catch(() => setFailed(true));
  }, []);

  const percent = plan?.monthlyMessageLimit ? Math.min(100, Math.round((plan.messagesUsed / plan.monthlyMessageLimit) * 100)) : 0;
  const state = plan?.trialActive ? "Free trial" : plan?.status === "active" ? "Active" : "Not active";

  return (
    <aside className={`${ui.panel} ${f.plan}`}>
      <span>Your plan</span>
      <strong>{plan ? plan.planName : failed ? "Not available" : "Loading…"}</strong>
      <p>{plan ? state : failed ? "Your plan could not be loaded. Open billing to try again." : ""}</p>
      {plan && (
        <>
          <div><i style={{ width: `${percent}%` }} /></div>
          <small>{plan.messagesUsed.toLocaleString("en-US")} of {plan.monthlyMessageLimit.toLocaleString("en-US")} messages</small>
        </>
      )}
      <Link href="/dashboard/settings/billing" className={ui.plain}>Manage plan</Link>
    </aside>
  );
}
