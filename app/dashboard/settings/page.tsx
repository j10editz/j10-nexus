import Link from "next/link";
import { Bell, ChevronRight, CreditCard, History, MessageSquare, Plug, User } from "lucide-react";

import PlanUsageCard from "@/components/dashboard/PlanUsageCard";
import f from "@/components/dashboard/feed.module.css";
import ui from "@/components/dashboard/ui.module.css";
import { requireUser } from "@/lib/auth";
import { getUserPlatformRole } from "@/lib/workspaces/server";

const LINKS = [
  { icon: User, title: "Your account", note: "Name, phone, time zone and email", href: "/dashboard/settings/account" },
  { icon: CreditCard, title: "Billing", note: "Plan, card and invoices", href: "/dashboard/settings/billing" },
  { icon: Plug, title: "Connections", note: "Website chat, text messages, WhatsApp and Telegram", href: "/dashboard/connections" },
  { icon: Bell, title: "Notifications", note: "What J10 told you", href: "/dashboard/notifications" },
  { icon: History, title: "Activity", note: "What changed in this workspace", href: "/dashboard/activity" },
];
const FOUNDER_LINK = { icon: MessageSquare, title: "Text numbers", note: "Businesses that asked for a number. Only you see this.", href: "/dashboard/settings/text-numbers" };

export default async function SettingsPage() {
  const user = await requireUser();
  const links = (await getUserPlatformRole(user.id)) === "platform_founder" ? [...LINKS, FOUNDER_LINK] : LINKS;
  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Settings</h1>
          <p>Signed in as {user.email}</p>
        </div>
      </header>
      <div className={f.links}>
        <nav className={`${ui.panel} ${ui.rows}`} aria-label="Settings">
          {links.map(({ icon: Icon, title, note, href }) => (
            <Link key={href} href={href} className={f.link}>
              <Icon size={19} strokeWidth={1.7} />
              <span><strong>{title}</strong><small>{note}</small></span>
              <ChevronRight size={18} />
            </Link>
          ))}
        </nav>
        <PlanUsageCard />
      </div>
    </div>
  );
}
