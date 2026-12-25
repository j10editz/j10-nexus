import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import J10Buddy from "@/components/brand/J10Buddy";
import { FOUNDING_SEATS, OFFERS } from "@/lib/billing/offer-prices";
import { PUBLIC_PLANS } from "@/lib/billing/plans";
import s from "./plan-card.module.css";

const plan = PUBLIC_PLANS[0];
const { founding, standard } = OFFERS;

/** The one plan on sale, with the founding price next to the regular one. */
export default function PlanCard() {
  return (
    <article className={s.card} id="pricing-card-growth">
      <div className={s.offer}>
        <span className={s.badge}>First {FOUNDING_SEATS} clients</span>
        <div className={s.buddy}><J10Buddy mood="celebrate" size={116} /></div>
        <h3>{plan.name}</h3>
        <strong className={s.price}>${founding.monthly}<small>/month</small></strong>
        <p>+ ${founding.setup} one-time setup, done for you</p>
        <p className={s.keep}>Founding clients keep this monthly price while subscribed.</p>
        <Link href={`/login?intent=signup&plan=${plan.id}&trial=1`} id="cta-growth">Start 72-Hour Free Trial <ArrowRight size={17} /></Link>
        <p className={s.after}>After the first {FOUNDING_SEATS}: ${standard.setup} setup + ${standard.monthly}/month</p>
      </div>
      <div className={s.features}>
        <h4>What you get</h4>
        <ul>{plan.features.map((feature) => <li key={feature}><Check size={17} aria-hidden="true" />{feature}</li>)}</ul>
        <p className={s.note}>
          Your 72-hour free trial starts after you complete and approve Outcome Onboarding. Your final price is shown before you pay. Your US text number and those texts are included. Texting starts once phone carriers approve your number, which can take days or weeks.
        </p>
      </div>
    </article>
  );
}
