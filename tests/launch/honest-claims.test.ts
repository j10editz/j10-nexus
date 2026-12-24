import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the homepage only promises what works", () => {
  it.each(["RoyalHero", "RoyalMarketingSections"])("%s does not sell chat payment links", (name) => {
    const page = readFileSync(`components/marketing/${name}.tsx`, "utf8");
    expect(page).not.toMatch(/payment\s*(\\n)?links?|pay with stripe|stripe/i);
  });
});
