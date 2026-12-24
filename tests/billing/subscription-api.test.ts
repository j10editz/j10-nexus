import { describe, expect, it } from "vitest";
import { getPlanById, isSellablePlan, PLANS, PUBLIC_PLANS } from "@/lib/billing/plans";
import { resolvePlanLimits } from "@/lib/billing/stripe-webhook";

describe("Billing Subscription API & Tier Alignment", () => {
  it("sells exactly one plan and keeps the old ones private", () => {
    expect(PUBLIC_PLANS.map((plan) => plan.id)).toEqual(["growth"]);
    expect(PUBLIC_PLANS[0]).toMatchObject({ price: 149, setupFee: 299, messageLimit: 5000 });
    // The site, the terms and the counter promise the same thing.
    expect(PUBLIC_PLANS[0].features).toContain("200 AI conversations and 500 text segments a month");
    expect(PUBLIC_PLANS[0].annualPrice).toBeUndefined();

    // Existing subscriptions on old plans still resolve.
    for (const id of ["starter", "business", "enterprise", "founders3"]) {
      expect(getPlanById(id)).toMatchObject({ id, privateOnly: true });
      expect(isSellablePlan(id)).toBe(false);
    }
  });

  it("aligns API plan limits with Stripe webhook limit resolver", () => {
    for (const plan of PLANS) {
      const resolved = resolvePlanLimits(plan.id);
      expect(resolved.monthlyMessageLimit).toBe(plan.messageLimit);
    }
  });

  it("ensures all plans have distinctive feature arrays and descriptions", () => {
    for (const plan of PLANS) {
      expect(plan.features.length).toBeGreaterThanOrEqual(5);
      expect(plan.description.length).toBeGreaterThan(20);
      expect(plan.interval).toBe("month");
    }
  });
});
