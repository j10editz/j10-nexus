"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChevronRight } from "lucide-react";

import J10Buddy from "@/components/brand/J10Buddy";
import CountUp from "@/components/dashboard/CountUp";
import J10ThinkingState from "@/components/dashboard/J10ThinkingState";
import type { AppointmentItem, RevenueCommandDashboardData } from "@/types/revenue-dashboard";
import ui from "./ui.module.css";
import s from "./command-center.module.css";

type SetupStep = { id: string; label: string; done: boolean; href: string };

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** Shown in the owner's own time zone, not the server's. */
function appointmentTime(appointment: AppointmentItem) {
  const date = new Date(appointment.dateISO);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const today = date.toDateString() === new Date().toDateString();
  return { day: today ? "Today" : date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }), time };
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default function J10CommandCenter({ userName }: { userName: string; initialWorkspaceName?: string }) {
  const [data, setData] = useState<RevenueCommandDashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [steps, setSteps] = useState<SetupStep[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/dashboard/revenue-command", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload.success || !payload.data) throw new Error("unavailable");
        setData(payload.data);
      })
      .catch((reason) => {
        if (reason?.name !== "AbortError") setFailed(true);
      });
    // Setup progress is extra: the page works without it.
    fetch("/api/assistant", { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok && setSteps((await response.json()).steps ?? []))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  if (!data) {
    return (
      <div className={ui.page}>
        {failed ? <p className={ui.error}>Your numbers did not load. Refresh the page to try again.</p> : <J10ThinkingState label="Getting your day ready" />}
      </div>
    );
  }

  const firstName = userName.trim().split(" ")[0];
  const unfinished = steps.filter((step) => !step.done);
  const appointments = [...data.appointments.today, ...data.appointments.upcoming].slice(0, 4);
  // Setup steps already sit at the top of the page.
  const actions = data.recommendedActions.filter((action) => !unfinished.length || action.category !== "setup").slice(0, 4);
  const deals = data.revenueAttribution.recentWonDeals.slice(0, 3);
  const unread = data.recentActivity.filter((item) => item.isUnread).length;
  const revenue = Number(String(data.snapshot.revenueWon.value).replace(/[^\d.]/g, "")) || 0;

  return (
    <div className={ui.page}>
      <header className={s.head}>
        <div>
          <h1>{greeting()}{firstName ? `, ${firstName}` : ""}</h1>
          <p>{actions.length ? "Here is what needs you today." : "Nothing needs you right now."}</p>
        </div>
        <J10Buddy mood={unfinished.length ? "ask" : "wave"} size={84} />
      </header>

      {unfinished.length > 0 && (
        <section className={s.setup} aria-label="Setup">
          <div>
            <strong>{unfinished.length === 1 ? "One step left" : `${unfinished.length} steps left`}</strong>
            <span>Then J10 can answer your customers.</span>
            <i aria-hidden="true"><b style={{ width: `${((steps.length - unfinished.length) / steps.length) * 100}%` }} /></i>
          </div>
          <ol>
            {steps.map((step) => (
              <li key={step.id} data-done={step.done || undefined}>
                <Link href={step.href}>
                  <em aria-hidden="true">{step.done && <Check size={13} strokeWidth={3} />}</em>
                  {step.label}{step.done && <span className="sr-only"> (done)</span>}
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className={ui.stats} aria-label="Your business">
        <Link href="/dashboard/inbox"><span>Unread</span><strong><CountUp value={unread} /></strong><small>conversations</small></Link>
        <Link href="/dashboard/crm"><span>New customers</span><strong><CountUp value={Number(data.snapshot.newLeads.value) || 0} /></strong><small>this month</small></Link>
        <Link href="/dashboard/booking"><span>Booked</span><strong><CountUp value={Number(data.snapshot.appointmentsBooked.value) || 0} /></strong><small>coming up</small></Link>
        <Link href="/dashboard/crm?status=Won"><span>Paid</span><strong><CountUp value={revenue} format={(value) => money.format(value)} /></strong><small>confirmed payments</small></Link>
      </section>

      <div className={s.columns}>
        <section className={ui.panel}>
          <div className={ui.panelHead}><h2>Needs you</h2></div>
          <div className={ui.rows}>
            {actions.map((action) => (
              <Link href={action.actionHref} key={action.id} className={s.row}>
                <div><strong>{action.title}</strong><span>{action.reason}</span></div>
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            ))}
            {!actions.length && <p className={s.none}>You are all caught up.</p>}
          </div>
        </section>

        <section className={ui.panel}>
          <div className={ui.panelHead}><h2>Coming up</h2><Link href="/dashboard/booking">Calendar</Link></div>
          <div className={ui.rows}>
            {appointments.map((appointment) => {
              const { day, time } = appointmentTime(appointment);
              return (
                <Link href="/dashboard/booking" key={appointment.id} className={s.row}>
                  <div><strong>{appointment.clientName}</strong><span>{appointment.serviceRequested}</span></div>
                  <time dateTime={appointment.dateISO}><b>{time}</b>{day}</time>
                </Link>
              );
            })}
            {!appointments.length && <p className={s.none}>No bookings yet.</p>}
          </div>
        </section>

        {deals.length > 0 && (
          <section className={ui.panel}>
            <div className={ui.panelHead}><h2>Recent payments</h2></div>
            <div className={ui.rows}>
              {deals.map((deal) => (
                <div key={deal.id} className={s.row}>
                  <div><strong>{deal.clientName}</strong><span>{deal.serviceName}</span></div>
                  <time><b>{money.format(deal.amount)}</b>{deal.wonDate}</time>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
