import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { timeAgo } from "@/lib/dashboard/time-ago";

/** Every screen a customer can reach from the menu, plus sign-up. Hidden modules are not listed. */
const SCREENS = [
  "app/dashboard/inbox", "app/dashboard/crm", "app/dashboard/booking", "app/dashboard/marketing", "app/dashboard/reviews",
  "app/dashboard/bot-setup", "app/dashboard/knowledge", "app/dashboard/connections", "app/dashboard/notifications", "app/dashboard/activity",
  "app/dashboard/settings/account", "app/dashboard/settings/billing", "app/onboarding", "app/onboarding/outcome",
];
const FILES = [
  ...SCREENS.flatMap((folder) => readdirSync(folder).filter((name) => name.endsWith(".tsx")).map((name) => join(folder, name))),
  "app/dashboard/settings/page.tsx",
  ...["J10CommandCenter", "J10Companion", "PlanUsageCard", "Sheet", "Sidebar", "Topbar", "WorkspaceSwitcher"].map((name) => `components/dashboard/${name}.tsx`),
  ...["WhatsAppConnectionChoice", "WhatsAppEmbeddedSignup", "WhatsAppQrConnection"].map((name) => `components/whatsapp/${name}.tsx`),
  "components/integrations/TwilioConnectModal.tsx",
  "components/trial/TrialCountdown.tsx",
];

describe("the interface customers see", () => {
  it.each(FILES)("%s uses the mascot, not stock AI icons", (file) => {
    const icons = [...readFileSync(file, "utf8").matchAll(/import \{([^}]*)\} from "lucide-react"/g)].map((match) => match[1]).join(",");
    expect(icons).not.toMatch(/\b(Sparkles?|Zap|Bot|BotMessageSquare|Brain\w*|Cpu|Wand\w*|Rocket)\b/);
  });

  it.each(FILES)("%s has no made-up status or engine talk", (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/25ms|Gemini 3|Autopilot|AI workforce|tenant environment|J10 runtime|Provision(ing)? /);
  });

  it("says how long ago in plain words", () => {
    const now = Date.parse("2026-12-24T12:00:00Z");
    expect(timeAgo("2026-12-24T11:59:50Z", now)).toBe("Just now");
    expect(timeAgo("2026-12-24T11:15:00Z", now)).toBe("45 min ago");
    expect(timeAgo("2026-12-24T07:00:00Z", now)).toBe("5 h ago");
    expect(timeAgo("2026-12-23T10:00:00Z", now)).toBe("Yesterday");
    expect(timeAgo("not a date", now)).toBe("");
    expect(timeAgo(null, now)).toBe("");
  });
});
