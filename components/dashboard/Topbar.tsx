"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Bell, Menu, Search, UserCircle2 } from "lucide-react";

import {
  readyDashboardNavigationItems,
} from "@/lib/dashboard/navigation";
import { OPEN_ASSISTANT } from "@/components/dashboard/J10Companion";
import J10Face from "@/components/brand/J10Face";
import s from "./topbar.module.css";
import { createClient } from "@/lib/supabase";

type TopbarProps = {
  onOpenNavigation: () => void;
};

type NotificationsSummaryResponse = {
  success?: boolean;
  summary?: {
    attention?: number;
  };
};

export default function Topbar({
  onOpenNavigation,
}: TopbarProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const isDemo = searchParams.get("demo") === "true";

  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [attentionCount, setAttentionCount] = useState(0);

  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [dropdownAvatarFailed, setDropdownAvatarFailed] = useState(false);

  const [profileData, setProfileData] = useState<{
    displayName: string;
    jobTitle: string;
    workspaceRole: string;
    workspaceName: string;
    platformRole: string | null;
    email: string;
    avatarUrl: string | null;
    loading: boolean;
    authFailed?: boolean;
  }>(() => {
    if (isDemo) {
      return {
        displayName: "Demo Owner",
        jobTitle: "Sample Identity",
        workspaceRole: "Demo Workspace",
        workspaceName: "Apex Commercial & Home Services",
        platformRole: null,
        email: "demo.owner@apexservices.com",
        avatarUrl: null,
        loading: false,
      };
    }
    return {
      displayName: "User",
      jobTitle: "",
      workspaceRole: "",
      workspaceName: "",
      platformRole: null,
      email: "",
      avatarUrl: null,
      loading: true,
    };
  });

  useEffect(() => {
    setAvatarLoadFailed(false);
    setDropdownAvatarFailed(false);
  }, [profileData.avatarUrl]);

  useEffect(() => {
    if (isDemo) {
      setProfileData({
        displayName: "Demo Owner",
        jobTitle: "Sample Identity",
        workspaceRole: "Demo Workspace",
        workspaceName: "Apex Commercial & Home Services",
        platformRole: null,
        email: "demo.owner@apexservices.com",
        avatarUrl: null,
        loading: false,
      });
      return;
    }

    let cancelled = false;

    async function loadProfile() {
      try {
        const res = await fetch("/api/account/profile", { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) {
            setProfileData((prev) => ({
              ...prev,
              loading: false,
              workspaceRole: "Authorization unavailable",
              workspaceName: "No Active Workspace",
              authFailed: true,
            }));
          }
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        if (!data.success) {
          setProfileData((prev) => ({
            ...prev,
            loading: false,
            workspaceRole: "Authorization unavailable",
            workspaceName: "No Active Workspace",
            authFailed: true,
          }));
          return;
        }

        const roleLabels: Record<string, string> = {
          owner: "Owner",
          admin: "Admin",
          manager: "Manager",
          agent: "Agent",
          viewer: "Viewer",
        };

        const resolvedRole = data.activeWorkspaceRole
          ? roleLabels[data.activeWorkspaceRole] || data.activeWorkspaceRole
          : "No Workspace";

        setProfileData({
          displayName:
            data.profile?.display_name ||
            (data.user?.email ? data.user.email.split("@")[0] : "User"),
          jobTitle: data.profile?.job_title || "",
          workspaceRole: resolvedRole,
          workspaceName: data.activeWorkspaceName || "No Active Workspace",
          platformRole: data.platformRole || null,
          email: data.user?.email || "",
          avatarUrl: data.profile?.avatar_url || null,
          loading: false,
        });
      } catch {
        if (!cancelled) {
          setProfileData((prev) => ({
            ...prev,
            loading: false,
            workspaceRole: "Authorization unavailable",
            workspaceName: "No Active Workspace",
            authFailed: true,
          }));
        }
      }
    }

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [isDemo]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    function handleKeyboard(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (event.key === "/" && !typing) {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }

      if (event.key === "Escape") {
        setSearchOpen(false);
        setProfileOpen(false);
        searchInputRef.current?.blur();
      }
    }

    window.addEventListener("keydown", handleKeyboard);

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyboard
      );
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadNotificationSummary() {
      try {
        const response = await fetch(
          "/api/dashboard/notifications?limit=25",
          {
            method: "GET",
            cache: "no-store",
          }
        );

        if (!response.ok) {
          return;
        }

        const data =
          (await response.json()) as
            NotificationsSummaryResponse;

        if (!cancelled && data.success) {
          setAttentionCount(
            Math.max(
              0,
              Number(
                data.summary?.attention ?? 0
              )
            )
          );
        }
      } catch {
        // The notification center shows its own recoverable error state.
      }
    }

    void loadNotificationSummary();
    const refresh = setInterval(() => void loadNotificationSummary(), 60_000);

    return () => {
      cancelled = true;
      clearInterval(refresh);
    };
  }, []);

  const results = useMemo(() => {
    const normalizedQuery =
      query.trim().toLowerCase();

    if (!normalizedQuery) {
      return readyDashboardNavigationItems;
    }

    return readyDashboardNavigationItems
      .filter((item) =>
        `${item.label} ${item.description}`
          .toLowerCase()
          .includes(normalizedQuery)
      )
      .slice(0, 7);
  }, [query]);

  function navigate(href: string) {
    setQuery("");
    setSearchOpen(false);
    setProfileOpen(false);
    router.push(href);

  }

  function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const firstResult = results[0];

    if (firstResult?.href) {
      navigate(firstResult.href);
    }
  }

  async function handleSignOut() {
    setProfileOpen(false);
    try {
      await createClient().auth.signOut();
    } catch {}
    router.replace("/login");
    router.refresh();
  }

  const roleKnown = !["Authorization unavailable", "No Workspace", ""].includes(profileData.workspaceRole);
  const badges = [
    profileData.platformRole === "platform_founder" && "Founder",
    profileData.platformRole === "platform_admin" && "Platform Admin",
    profileData.workspaceRole === "Owner" ? "Owner" : roleKnown ? profileData.workspaceRole : "No Active Workspace",
  ].filter(Boolean);

  function avatar(size: 24 | 36, failed: boolean, onError: () => void) {
    if (!profileData.avatarUrl || failed) {
      return size === 24
        ? <UserCircle2 size={24} strokeWidth={1.5} aria-hidden="true" />
        : <UserCircle2 size={36} strokeWidth={1.3} aria-hidden="true" />;
    }
    return size === 24
      ? <img src={profileData.avatarUrl} alt={`${profileData.displayName} avatar`} width={24} height={24} className="h-[26px] w-[26px] rounded-full object-cover" referrerPolicy="no-referrer" onError={onError} />
      : <img src={profileData.avatarUrl} alt={`${profileData.displayName} avatar`} width={36} height={36} className="h-9 w-9 rounded-full object-cover" referrerPolicy="no-referrer" onError={onError} />;
  }

  return (
    <header className={s.bar}>
      <button type="button" onClick={onOpenNavigation} aria-label="Open navigation" className={`${s.icon} ${s.menu}`}><Menu size={20} /></button>

      <form onSubmit={handleSubmit} className={s.search}>
        <Search size={16} aria-hidden="true" />
        <input
          ref={searchInputRef}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }}
          onFocus={() => setSearchOpen(true)}
          onBlur={() => setSearchOpen(false)}
          placeholder="Go to a page"
          aria-label="Go to a page"
        />
        {!query && <kbd>/</kbd>}
        {searchOpen && (
          // Keeps the box focused while a result is being clicked.
          <div className={`${s.pop} ${s.results}`} onMouseDown={(event) => event.preventDefault()}>
            {results.map((item) => (
              <button key={item.id} type="button" onClick={() => { navigate(item.href); searchInputRef.current?.blur(); }}>
                <strong>{item.label}</strong><small>{item.description}</small>
              </button>
            ))}
            {!results.length && <p>No page called “{query}”.</p>}
          </div>
        )}
      </form>

      <div className={s.right}>
        <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_ASSISTANT))} data-ask-j10 className={s.ask} aria-label="Ask J10 AI">
          <J10Face size={26} /><span>Ask J10</span>
        </button>

        <Link href="/dashboard/notifications" className={s.icon} aria-label={attentionCount > 0 ? `${attentionCount} notifications need attention` : "Open notifications"}>
          <Bell size={18} strokeWidth={1.8} />
          {attentionCount > 0 && <b>{Math.min(attentionCount, 99)}</b>}
        </Link>

        <div className={s.profile} ref={profileMenuRef}>
          <button type="button" onClick={() => setProfileOpen((open) => !open)} aria-expanded={profileOpen} aria-label="Open user profile menu" className={s.icon}>
            {avatar(24, avatarLoadFailed, () => setAvatarLoadFailed(true))}
          </button>

          {profileOpen && (
            <div className={`${s.pop} ${s.account}`}>
              <div className={s.me}>
                {avatar(36, dropdownAvatarFailed, () => setDropdownAvatarFailed(true))}
                <div>
                  <strong>{profileData.loading ? "Loading…" : profileData.displayName}</strong>
                  <small>{profileData.email}</small>
                  <small>{isDemo ? "Sample account" : profileData.loading ? "" : badges.join(" · ")}</small>
                </div>
              </div>
              <Link href="/dashboard/settings/account" onClick={() => setProfileOpen(false)}>Your account</Link>
              <Link href="/dashboard/settings" onClick={() => setProfileOpen(false)}>Settings</Link>
              <button type="button" onClick={handleSignOut}>Sign out</button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
