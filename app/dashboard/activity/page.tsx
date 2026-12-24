"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";

import f from "@/components/dashboard/feed.module.css";
import ui from "@/components/dashboard/ui.module.css";
import { timeAgo } from "@/lib/dashboard/time-ago";

type ActivityItem = {
  id: string;
  action: string;
  entity_type: string;
  title: string;
  description: string | null;
  created_at: string;
};

/** Where to go to see the thing that changed. */
function hrefFor(item: ActivityItem): string | null {
  const words = `${item.action} ${item.entity_type}`.toLowerCase();
  if (/integration|oauth|webhook/.test(words)) return "/dashboard/connections";
  if (words.includes("whatsapp")) return "/dashboard/inbox";
  if (words.includes("crm")) return "/dashboard/crm";
  if (words.includes("campaign")) return "/dashboard/marketing";
  if (words.includes("knowledge")) return "/dashboard/knowledge";
  return null;
}

export default function ActivityPage() {
  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard/activity?limit=100", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error();
      setActivity(data.activity ?? []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return (activity ?? []).filter((item) => !words || `${item.title} ${item.description ?? ""}`.toLowerCase().includes(words));
  }, [activity, query]);

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Activity</h1>
          <p>What changed in this workspace. The last 100 changes.</p>
        </div>
      </header>

      {activity && activity.length > 0 && (
        <div className={ui.toolbar}>
          <label className={ui.search}><Search size={17} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" aria-label="Search activity" /></label>
        </div>
      )}

      {!activity && !failed ? (
        <div className={f.gap} aria-hidden="true">{[0, 1, 2, 3].map((row) => <div key={row} className={ui.skeleton} />)}</div>
      ) : failed ? (
        <div className={`${ui.panel} ${ui.empty} ${f.gap}`}>
          <h2>The activity did not load</h2>
          <p>Check your internet and try again.</p>
          <button type="button" className={ui.plain} onClick={() => void load()}>Try again</button>
        </div>
      ) : shown.length === 0 ? (
        <div className={`${ui.panel} ${ui.empty} ${f.gap}`}>
          <h2>{query ? "Nothing found" : "Nothing yet"}</h2>
          <p>{query ? "Try another word." : "Changes to your customers, campaigns and connections show up here."}</p>
        </div>
      ) : (
        <div className={`${ui.panel} ${ui.rows}`}>
          {shown.map((item) => {
            const href = hrefFor(item);
            const content = (
              <>
                <div><strong>{item.title}</strong><time dateTime={item.created_at}>{timeAgo(item.created_at)}</time></div>
                {item.description && <p>{item.description}</p>}
              </>
            );
            return href ? <Link key={item.id} href={href} className={f.item}>{content}</Link> : <div key={item.id} className={f.item}>{content}</div>;
          })}
        </div>
      )}
    </div>
  );
}
