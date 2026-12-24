"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  House,
  Megaphone,
  MessageSquare,
  Plug,
  Settings,
  ThumbsUp,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import J10Face from "@/components/brand/J10Face";
import WorkspaceSwitcher from "@/components/dashboard/WorkspaceSwitcher";
import {
  dashboardNavigationSections,
  dashboardSettingsItem,
  type DashboardIconName,
  type DashboardNavigationItem,
} from "@/lib/dashboard/navigation";
import s from "./sidebar.module.css";

const icons: Record<Exclude<DashboardIconName, "mascot">, LucideIcon> = {
  book: BookOpen,
  calendar: CalendarDays,
  home: House,
  marketing: Megaphone,
  message: MessageSquare,
  plug: Plug,
  review: ThumbsUp,
  settings: Settings,
  users: Users,
};

function NavIcon({ name }: { name: DashboardIconName }) {
  if (name === "mascot") return <J10Face size={22} className={s.face} />;
  const Icon = icons[name];
  return <Icon size={17} strokeWidth={1.7} aria-hidden="true" />;
}

export default function Sidebar({ mobileOpen = false, onClose }: { mobileOpen?: boolean; onClose?: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function isActive(item: DashboardNavigationItem) {
    const route = item.href?.split(/[?#]/)[0];
    if (!route) return false;
    if (route === "/dashboard") return pathname === route;
    if (item.id === "ai-receptionist") return pathname === route && searchParams.get("tab") !== "operator";
    return pathname === route || pathname.startsWith(`${route}/`);
  }

  function renderItem(item: DashboardNavigationItem) {
    if (!item.href || item.status !== "ready") return null;
    return (
      <Link key={item.id} href={item.href} onClick={() => onClose?.()} className={s.item} aria-current={isActive(item) ? "page" : undefined}>
        <NavIcon name={item.icon} />
        {item.label}
      </Link>
    );
  }

  return (
    <>
      {mobileOpen && <button type="button" aria-label="Close navigation" className={s.shade} onClick={onClose} />}

      <aside className={s.bar} data-open={mobileOpen || undefined}>
        <div className={s.brand}>
          <Link href="/dashboard" onClick={() => onClose?.()}>
            <Image src="/brand/j10-logo.png" alt="" width={26} height={26} />
            <span>J10 <b className="j10-gold-text">NEXUS</b></span>
          </Link>
          <button type="button" onClick={onClose} aria-label="Close navigation"><X size={18} /></button>
        </div>

        <WorkspaceSwitcher />

        <nav className={s.nav} aria-label="Main">
          {dashboardNavigationSections.map((section) => (
            <div key={section.title}>
              <h2>{section.title}</h2>
              {section.items.map(renderItem)}
            </div>
          ))}
        </nav>

        <div className={s.foot}>{renderItem(dashboardSettingsItem)}</div>
      </aside>
    </>
  );
}
