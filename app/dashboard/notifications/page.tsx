"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import f from "@/components/dashboard/feed.module.css";
import ui from "@/components/dashboard/ui.module.css";
import { Switch } from "@/app/dashboard/bot-setup/BookingRules";
import { timeAgo } from "@/lib/dashboard/time-ago";
import TelegramAlerts from "./TelegramAlerts";

type NotificationItem = {
  id: string;
  kind: string;
  title: string;
  message: string;
  occurredAt: string | null;
  needsAttention: boolean;
  href: string;
};

const READ_STORAGE_KEY = "j10-notifications-read-v1";

function savedReadIds(): Set<string> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(READ_STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [onlyOpen, setOnlyOpen] = useState(false);
  /** Null until the saved choice is known. */
  const [digest, setDigest] = useState<boolean | null>(null);
  const [digestFailed, setDigestFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard/notifications?limit=100", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error();
      setItems(data.notifications ?? []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    setReadIds(savedReadIds());
    void load();
    void fetch("/api/follow-ups", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => data.success && setDigest(data.settings.digest))
      .catch(() => undefined);
  }, [load]);

  async function saveDigest(on: boolean) {
    setDigest(on);
    const saved = await fetch("/api/follow-ups", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ digest: on }) })
      .then((response) => response.ok)
      .catch(() => false);
    if (!saved) setDigest(!on);
    setDigestFailed(!saved);
  }

  function markRead(ids: string[]) {
    const next = new Set([...readIds, ...ids]);
    setReadIds(next);
    try {
      window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify([...next]));
    } catch {
      // Reading still works when the browser blocks storage.
    }
  }

  const all = items ?? [];
  const shown = onlyOpen ? all.filter((item) => item.needsAttention) : all;
  const unread = all.filter((item) => !readIds.has(item.id));

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Notifications</h1>
          <p>What J10 wants you to know.</p>
        </div>
        {unread.length > 0 && <button type="button" className={ui.plain} onClick={() => markRead(all.map((item) => item.id))}>Mark all as read</button>}
      </header>

      {digest !== null && (
        <div className={f.digest}>
          <Switch on={digest} label="Morning summary" hint="Today's bookings, yesterday's numbers and what waits for you. Around 8 AM, skipped on quiet days." onChange={(on) => void saveDigest(on)} />
          {digestFailed && <p className={ui.error} role="alert">That did not save. Only an owner, admin or manager can change it.</p>}
        </div>
      )}

      <div className={f.digest}><TelegramAlerts /></div>

      {all.length > 0 && (
        <div className={ui.toolbar}>
          <div className={ui.segment}>
            <button type="button" aria-pressed={!onlyOpen} onClick={() => setOnlyOpen(false)}>All</button>
            <button type="button" aria-pressed={onlyOpen} onClick={() => setOnlyOpen(true)}>Needs you</button>
          </div>
        </div>
      )}

      {!items && !failed ? (
        <div className={f.gap} aria-hidden="true">{[0, 1, 2, 3].map((row) => <div key={row} className={ui.skeleton} />)}</div>
      ) : failed ? (
        <div className={`${ui.panel} ${ui.empty} ${f.gap}`}>
          <h2>Your notifications did not load</h2>
          <p>Check your internet and try again.</p>
          <button type="button" className={ui.plain} onClick={() => void load()}>Try again</button>
        </div>
      ) : shown.length === 0 ? (
        <div className={`${ui.panel} ${ui.empty} ${f.gap}`}>
          <h2>{onlyOpen ? "Nothing needs you" : "Nothing new"}</h2>
          <p>J10 tells you here when a call is missed or a customer needs you.</p>
        </div>
      ) : (
        <div className={`${ui.panel} ${ui.rows}`}>
          {shown.map((item) => (
            <Link key={item.id} href={item.href} className={f.item} data-unread={!readIds.has(item.id) || undefined} data-bad={item.kind === "failure" || undefined} onClick={() => markRead([item.id])}>
              <div><strong>{item.title}</strong><time dateTime={item.occurredAt ?? undefined}>{timeAgo(item.occurredAt)}</time></div>
              <p>{item.message}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
