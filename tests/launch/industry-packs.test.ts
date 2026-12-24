import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { INDUSTRY_OPTIONS, INDUSTRY_PACKS, industryId, industryPrompt, parseServices } from "@/lib/industries/packs";

describe("industry packs", () => {
  it("offers the seven types of business", () => {
    expect(INDUSTRY_OPTIONS.map(({ id }) => id).sort()).toEqual(["auto_repair", "clinic", "general", "home_services", "real_estate", "restaurant", "salon"]);
  });

  it("treats anything unknown as a general business", () => {
    expect([undefined, null, "", "toString", "spaceship"].map(industryId)).toEqual(Array(5).fill("general"));
    expect(industryId("Salon & barber")).toBe("salon");
  });

  it("gives each business only its own rules", () => {
    expect(industryPrompt("home_services")).toMatch(/smell gas/);
    expect(industryPrompt("clinic")).toMatch(/Never give medical/);
    expect(industryPrompt("real_estate")).toMatch(/fair housing/);
    for (const { id } of INDUSTRY_OPTIONS.filter((option) => option.id !== "home_services")) expect(industryPrompt(id)).not.toMatch(/plumb|hvac|smell gas/i);
  });

  it("never suggests a price", () => {
    expect(JSON.stringify(INDUSTRY_PACKS)).not.toMatch(/\$\d/);
  });

  it("reads the services an owner typed", () => {
    expect(parseServices("Haircut $30, Color\nFull remodel $1,200; ").map(({ name, price }) => [name, price])).toEqual([["Haircut", "$30"], ["Color", ""], ["Full remodel", "$1,200"]]);
    expect(parseServices(undefined)).toEqual([]);
  });

  it("keeps trade words out of the core", () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]));
    for (const file of ["ai", "sms", "omnichannel", "leads", "revenue", "notifications", "billing", "inbox"].flatMap((dir) => files(join("lib", dir)))) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/plumb|hvac|water heater/i);
    }
  });
});
