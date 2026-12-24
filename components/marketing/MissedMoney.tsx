"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import J10Buddy from "@/components/brand/J10Buddy";
import { OFFERS } from "@/lib/billing/offer-prices";
import { jobsToCover, missedMoney } from "@/lib/marketing/missed-money";
import s from "./missed-money.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export default function MissedMoney() {
  const [calls, setCalls] = useState(6);
  const [job, setJob] = useState(350);
  const [booked, setBooked] = useState(30);
  const total = missedMoney(calls, job, booked);
  const jobs = jobsToCover(OFFERS.standard.monthly, job);

  const sliders = [
    { label: "Missed calls a week", value: calls, shown: String(calls), set: setCalls, min: 0, max: 40, step: 1 },
    { label: "Average job", value: job, shown: money.format(job), set: setJob, min: 50, max: 3000, step: 50 },
    { label: "Would have booked", value: booked, shown: `${booked}%`, set: setBooked, min: 5, max: 90, step: 5 },
  ];

  return (
    <section className={s.section} aria-labelledby="missed-money">
      <div className={s.card}>
        <div className={s.controls}>
          <p className={s.kicker}>Quick question</p>
          <h2 id="missed-money">What do missed calls cost you?</h2>
          {sliders.map((slider) => (
            <label key={slider.label}>
              <span>{slider.label}<b>{slider.shown}</b></span>
              <input type="range" min={slider.min} max={slider.max} step={slider.step} value={slider.value} onChange={(event) => slider.set(Number(event.target.value))} />
            </label>
          ))}
        </div>
        <div className={s.result}>
          <J10Buddy mood={total === 0 ? "celebrate" : total < 1000 ? "think" : "oops"} size={128} />
          <div aria-live="polite">
            <small>Walking away each month</small>
            <strong>{money.format(total)}</strong>
            <p>{jobs === 1 ? "One saved job" : `${jobs} saved jobs`} a month would cover the {money.format(OFFERS.standard.monthly)} plan.</p>
          </div>
          <Link href="/pricing">See the plan <ArrowRight size={17} /></Link>
          <small className={s.note}>Simple multiplication of your own numbers, not a promise of results.</small>
        </div>
      </div>
    </section>
  );
}
