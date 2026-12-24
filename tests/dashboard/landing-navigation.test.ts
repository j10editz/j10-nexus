import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("landing page navigation", () => {
  it("connects the navbar calls to action to real destinations", async () => {
    const source = await readFile("components/Navbar.tsx", "utf8");
    expect(source).toContain('"/#product"');
    expect(source).toContain('href="/login"');
    expect(source).toContain('"/pricing"');
    expect(source).toContain('"/contact"');
    expect(source).not.toContain('href="#"');
  });

  it("centers the public story on the approved launch capabilities", async () => {
    const source = await readFile("components/marketing/RoyalHero.tsx", "utf8");
    for (const capability of ["AI Receptionist", "Lead\\nQualification", "Appointment\\nBooking", "Unified\\nInbox", "CRM", "Missed-call\\nText-back"]) {
      expect(source).toContain(capability);
    }
  });

  it("keeps a direct pricing and signup path in the public story", async () => {
    const source = await readFile("components/marketing/RoyalHero.tsx", "utf8");
    expect(source).toContain("/pricing");
    expect(source).toContain("intent=signup&plan=growth&trial=1");
  });
});
