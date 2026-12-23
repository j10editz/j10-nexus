"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { PUBLIC_PLANS, type PlanDefinition } from "@/lib/billing/plans";

export default function Pricing() {
  const [interval, setInterval] = useState<"month" | "year">("month");

  return (
    <div className="relative mx-auto max-w-[1280px] px-5 lg:px-8">
      {/* Header */}
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-[#efc76b]">
          Simple, Transparent Pricing
        </p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-[-0.04em] text-white sm:text-6xl">
          Operating capacity built{" "}
          <span className="text-[#ad71ff]">for your business.</span>
        </h1>
        <p className="mt-5 text-base leading-7 text-[#aaa4ba] sm:text-lg">
          Every plan connects the same unified J10 revenue workflow. Start with what you need and scale your message volume and AI operator capacity as demand grows.
        </p>

        {/* Monthly / Annual Toggle */}
        <div className="mt-10 flex items-center justify-center" role="group" aria-label="Billing frequency">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#9674dc]/35 bg-[#121027] p-1.5">
            <button
              type="button"
              id="billing-interval-monthly"
              aria-pressed={interval === "month"}
              onClick={() => setInterval("month")}
              className={`cursor-pointer rounded-full px-5 py-2 text-xs font-semibold transition-all duration-200 ${
                interval === "month"
                  ? "border border-[#aa7aff] bg-[#5922e8] text-white shadow-[0_0_22px_rgba(114,62,229,0.46)]"
                  : "text-[#d6cde6] hover:text-white"
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              id="billing-interval-annual"
              aria-pressed={interval === "year"}
              onClick={() => setInterval("year")}
              className={`flex cursor-pointer items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold transition-all duration-200 ${
                interval === "year"
                  ? "border border-[#aa7aff] bg-[#5922e8] text-white shadow-[0_0_22px_rgba(114,62,229,0.46)]"
                  : "text-[#d6cde6] hover:text-white"
              }`}
            >
              <span>Annual Billing</span>
              <span className="rounded-full border border-[#efc76b]/35 bg-[#efc76b]/15 px-2 py-0.5 text-[10px] font-bold text-[#f1cb70]">
                2 Months Free
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Pricing Grid */}
      <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {PUBLIC_PLANS.map((plan: PlanDefinition) => {
          const isPopular = plan.popular;
          const isEnterprise = plan.quoteOnly || plan.id === "enterprise";

          let displayAmount = plan.price;
          const subText = "/mo";
          let billingNote = "Billed monthly";

          if (isEnterprise) {
            displayAmount = plan.price;
            billingNote = "Starting from $199 · Custom quote";
          } else if (interval === "year" && plan.annualPrice) {
            displayAmount = Math.round(plan.annualPrice / 12);
            billingNote = `$${plan.annualPrice} billed annually (10x monthly)`;
          }

          return (
            <article
              key={plan.id}
              id={`pricing-card-${plan.id}`}
              className={`relative flex flex-col justify-between rounded-[21px] p-6 sm:p-7 transition-all duration-300 ${
                isPopular
                  ? "border border-[#a66fff] bg-[#0e0a1b]/90 shadow-[0_0_45px_rgba(119,48,215,0.22)]"
                  : "border border-[#74569e]/45 bg-[#0e0a1b]/75 hover:border-[#b27aff]/60"
              }`}
            >
              {isPopular && (
                <span className="absolute -top-3 right-5 inline-flex items-center rounded-full bg-[#7130ea] px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white shadow-md">
                  Most Popular
                </span>
              )}

              {isEnterprise && (
                <span className="absolute -top-3 right-5 inline-flex items-center rounded-full border border-[#efc76b]/45 bg-[#161021] px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#efc76b]">
                  Custom SLA
                </span>
              )}

              <div>
                <h2 className="text-2xl font-bold tracking-tight text-white">{plan.name}</h2>
                <p className="mt-2 min-h-[44px] text-xs leading-5 text-[#aaa1ba]">
                  {plan.description}
                </p>

                {/* Price Display */}
                <div className="mt-5 border-y border-white/[0.08] py-4">
                  <div className="flex items-baseline gap-1">
                    {isEnterprise && (
                      <span className="mr-1 text-xs font-semibold uppercase text-[#efc76b]">From</span>
                    )}
                    <span className="text-4xl font-extrabold text-white">${displayAmount}</span>
                    <span className="text-xs font-medium text-[#aaa1b7]">{subText}</span>
                  </div>
                  <p className="mt-1 text-[11px] font-medium text-[#efc76b]">
                    {billingNote}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-white/90">
                    {plan.messageLimit.toLocaleString()} automated messages / mo
                  </p>
                </div>

                {/* Capabilities */}
                <div className="mt-5">
                  <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[#9c94aa]">
                    Included Capabilities
                  </p>
                  <ul className="space-y-2.5 text-xs leading-5 text-[#ded8e7]">
                    {plan.features.map((feature: string) => (
                      <li key={feature} className="flex items-start gap-2">
                        <Check size={15} className="mt-0.5 shrink-0 text-[#efc76b]" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* CTA Action */}
              <div className="mt-8 border-t border-white/[0.08] pt-4">
                {isEnterprise ? (
                  <Link
                    href="/contact?topic=enterprise"
                    id={`cta-${plan.id}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#efc76b]/55 bg-[#161021] py-3 text-xs font-bold text-[#efc76b] transition hover:bg-[#efc76b]/10"
                  >
                    Contact Sales <ArrowRight size={14} />
                  </Link>
                ) : (
                  <Link
                    href={`/login?intent=signup&plan=${plan.id}&interval=${interval}&trial=1`}
                    id={`cta-${plan.id}`}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold transition ${
                      isPopular
                        ? "border border-[#a676ff] bg-[linear-gradient(115deg,#4111bb,#7d41f6)] text-white shadow-[0_0_25px_rgba(100,49,187,0.3)] hover:brightness-110"
                        : "border border-[#a676ff]/45 bg-[#161027] text-white hover:border-[#a676ff] hover:bg-[#21153b]"
                    }`}
                  >
                    Start 72-Hour Free Trial <ArrowRight size={14} />
                  </Link>
                )}
                <p className="mt-2.5 text-center text-[10px] text-[#9c94aa]">
                  {isEnterprise
                    ? "Tailored SLA · Dedicated onboarding"
                    : "72-hour free trial starts after Outcome Onboarding approval."}
                </p>
              </div>
            </article>
          );
        })}
      </div>

      {/* Disclosures & Bottom CTA */}
      <div className="mx-auto mt-12 max-w-4xl space-y-3">
        <div className="rounded-2xl border border-[#8a65c6]/25 bg-[#0e0b1a]/75 p-4 text-center text-xs leading-relaxed text-[#aaa4ba]">
          <strong className="text-white">Provider Usage Disclosures:</strong> Third-party provider infrastructure fees (including Meta WhatsApp Cloud API conversation charges, AI model compute, and telephony carriers) are billed separately based on direct provider consumption.
        </div>
        <div className="rounded-2xl border border-[#8a65c6]/20 bg-[#0e0b1a]/55 p-3 text-center text-[11px] leading-relaxed text-[#9c94aa]">
          Your 72-hour free trial starts after you complete and approve Outcome Onboarding. Enterprise tier requires a custom sales agreement. Subscriptions can be modified or canceled anytime directly in workspace billing settings.
        </div>
      </div>

      <div className="mt-12 rounded-[24px] border border-[#8b5ce5]/50 bg-[radial-gradient(ellipse_at_center,rgba(65,24,122,0.7),rgba(8,6,23,0.8))] px-6 py-10 text-center">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-[#efc76b]">
          Guided Setup
        </p>
        <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Not sure which plan fits <span className="text-[#ad71ff]">your volume?</span>
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-[#aaa4ba]">
          Start with Growth free for 72 hours after Outcome Onboarding, or talk with our team for multi-location and custom capacity.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href={`/login?intent=signup&plan=growth&interval=${interval}&trial=1`}
            className="inline-flex items-center gap-2 rounded-xl border border-[#a676ff] bg-[linear-gradient(115deg,#4111bb,#7d41f6)] px-5 py-3 text-xs font-bold text-white shadow-[0_0_25px_rgba(100,49,187,0.3)] transition hover:brightness-110"
          >
            Start Growth Trial <ArrowRight size={15} />
          </Link>
          <Link
            href="/contact?topic=enterprise"
            className="inline-flex items-center gap-2 rounded-xl border border-[#b69455] bg-transparent px-5 py-3 text-xs font-bold text-white transition hover:bg-[#efc76b]/10"
          >
            Talk to Sales <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </div>
  );
}
