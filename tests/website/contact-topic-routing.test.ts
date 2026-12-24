import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL = "support@example.com";
});

// Site chrome is irrelevant to topic routing.
vi.mock("@/components/Navbar", () => ({ default: () => null }));
vi.mock("@/components/Footer", () => ({ default: () => null }));

import ContactPage from "@/app/contact/page";
import SecurityPage from "@/app/security/page";
import Pricing from "@/components/Pricing";

/** Labels of the inquiry-topic buttons currently highlighted as selected. */
async function selectedTopics(topic?: string | string[]) {
  const page = await ContactPage({ searchParams: Promise.resolve({ topic }) });
  const html = renderToStaticMarkup(page);
  const group = html.match(/aria-label="Inquiry topic">(.*?)<\/div>/)?.[1] ?? "";

  return [...group.matchAll(/<button[^>]*class="([^"]*)"[^>]*>(.*?)<\/button>/g)]
    .filter(([, className]) => className.includes("bg-[#5922e8]"))
    .map(([, , label]) => label.replaceAll("&amp;", "&"));
}

/** Topics requested by every /contact?topic= link a component renders. */
function linkedTopics(component: ComponentType) {
  const html = renderToStaticMarkup(createElement(component));
  return [...html.matchAll(/href="\/contact\?topic=([^"&]+)"/g)].map(([, topic]) => topic);
}

describe("contact topic routing", () => {
  it.each([
    ["support", "Workspace & Setup"],
    ["enterprise", "Enterprise & Scale"],
    ["billing", "Billing & Trials"],
    ["security", "Security Disclosure"],
  ])("preselects the %s topic from the query string", async (topic, label) => {
    expect(await selectedTopics(topic)).toEqual([label]);
  });

  it.each([
    ["missing", undefined],
    ["unknown", "not-a-topic"],
    ["repeated", ["security", "billing"]],
  ])("falls back to workspace support when the topic is %s", async (_case, topic) => {
    expect(await selectedTopics(topic)).toEqual(["Workspace & Setup"]);
  });

  it("sends pricing sales links to the enterprise topic", () => {
    // The "More than one location?" link.
    expect(linkedTopics(Pricing)).toEqual(["enterprise"]);
  });

  it("sends security page links to the security topic", () => {
    // Header "Contact Security Team" and disclosure "Report Issue".
    expect(linkedTopics(SecurityPage)).toEqual(["security", "security"]);
  });
});
