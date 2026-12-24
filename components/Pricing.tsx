import Link from "next/link";
import PlanCard from "@/components/marketing/PlanCard";
import MissedMoney from "@/components/marketing/MissedMoney";

export default function Pricing() {
  return (
    <div className="relative">
      <div className="mx-auto max-w-3xl px-5 pb-14 text-center">
        <h1 className="text-4xl font-extrabold tracking-[-0.04em] text-white sm:text-6xl">
          One plan. <span className="j10-gold-text">Set up for you.</span>
        </h1>
        <p className="mt-5 text-base leading-7 text-[#bcb4cc] sm:text-lg">
          The AI front desk for plumbers and HVAC companies. No contract, cancel any time.
        </p>
      </div>
      <div className="px-4 pb-14"><PlanCard /></div>
      <MissedMoney />
      <p className="px-5 text-center text-sm text-[#aaa4ba]">
        More than one location? <Link href="/contact?topic=enterprise" className="font-semibold text-[#ecd9a4] underline underline-offset-4">Talk to us</Link>
      </p>
    </div>
  );
}
