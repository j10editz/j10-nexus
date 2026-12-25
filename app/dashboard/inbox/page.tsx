"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, Info, Phone, Search, X } from "lucide-react";

import J10Buddy from "@/components/brand/J10Buddy";
import J10Face from "@/components/brand/J10Face";
import { advanceThreadStage, CHANNEL_METADATA, filterInboxThreads, STAGE_METADATA } from "@/lib/inbox/service";
import { createClient } from "@/lib/supabase";
import type { InboxChannel, InboxDealStage, InboxMessage, InboxThread } from "@/types/inbox";
import s from "./inbox.module.css";

type View = "list" | "chat" | "details";
type Show = "all" | "unread" | "yours";

const SHOW: { id: Show; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "yours", label: "Needs you" },
];

/** Where J10 can write to a customer, or remind the owner to. */
const ESTIMATE_CHANNELS: InboxChannel[] = ["telegram", "sms", "whatsapp", "messenger", "instagram"];
const META_CHANNELS: InboxChannel[] = ["whatsapp", "messenger", "instagram"];
const DAY = 86_400_000;

/** While someone types, the server is told at most this often. */
const TYPING_EVERY_MS = 4000;

const isWide = () => window.matchMedia("(min-width: 1024px)").matches;
const channelName = (channel: InboxChannel) => CHANNEL_METADATA[channel]?.label ?? "Message";
const isPhone = (value: string) => /^\+?[\d\s().-]{7,}$/.test(value);

function initials(name: string) {
  const letters = name.split(/\s+/).map((part) => part.match(/[\p{L}\d]/u)?.[0]).filter(Boolean);
  return letters.slice(0, 2).join("").toUpperCase() || "?";
}

function clock(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function day(value: string) {
  const date = new Date(value);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(value).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: days > 300 ? "numeric" : undefined });
}

function when(value: string) {
  if (!value) return "";
  const minutes = Math.floor((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  return day(value) === "Today" ? clock(value) : day(value);
}

/** Replies written by the assistant are marked when they are stored. Older ones only carry its name. */
function isFromAI(message: InboxMessage) {
  const { isAiGenerated, is_ai_generated } = message.metadata ?? {};
  return Boolean(isAiGenerated || is_ai_generated) || /^(AI Receptionist|Missed-call text-back|J10)$|\(24\/7 Assistant\)$/.test(message.senderName);
}

export default function InboxPage() {
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState("");
  const [view, setView] = useState<View>("list");
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [show, setShow] = useState<Show>("all");
  const [channelFilter, setChannelFilter] = useState<"all" | InboxChannel>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLivePersisted, setIsLivePersisted] = useState(false);
  const [isLoadingThreads, setIsLoadingThreads] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isLockOverridden, setIsLockOverridden] = useState(false);
  /** One draft per conversation, so text never ends up with the wrong customer. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [aiBotEnabled, setAiBotEnabled] = useState(true);
  const [savingEstimate, setSavingEstimate] = useState(false);
  const [estimateFailed, setEstimateFailed] = useState(false);

  const stream = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const selectedThreadIdRef = useRef("");
  const scrolledThread = useRef("");
  const lastTypingPing = useRef(0);
  const isRealtimeHealthyRef = useRef(false);
  const chatInHistory = useRef(false);

  useEffect(() => {
    selectedThreadIdRef.current = selectedThreadId;
  }, [selectedThreadId]);

  useEffect(() => {
    if (!notice || notice.bad) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Fetch full messages for active thread
  const fetchThreadMessages = useCallback(async (threadId: string) => {
    if (!threadId) return;
    try {
      const res = await fetch(`/api/inbox/threads/${threadId}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && data.thread) {
        setThreads((prev) =>
          prev.map((t) => (t.id === threadId ? { ...t, ...data.thread } : t))
        );
      }
    } catch {
      // Keep current state
    }
  }, []);

  // Load the list without wiping messages that are already on screen
  const loadThreads = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingThreads(true);
    try {
      const res = await fetch("/api/inbox/threads", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success || !Array.isArray(data.threads)) throw new Error("load failed");
      const incoming = data.threads as InboxThread[];
      setThreads((prev) =>
        incoming.map((thread) => {
          const existing = prev.find((t) => t.id === thread.id);
          return { ...thread, messages: existing?.messages?.length ? existing.messages : thread.messages || [] };
        }),
      );
      setIsLivePersisted(true);
      setLoadFailed(false);
      // On a phone nothing opens by itself: opening a conversation marks it as read.
      setSelectedThreadId((current) =>
        current && incoming.some((t) => t.id === current) ? current : isWide() ? (incoming[0]?.id ?? "") : "",
      );
    } catch {
      if (!silent) setLoadFailed(true);
    } finally {
      if (!silent) setIsLoadingThreads(false);
    }
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    if (selectedThreadId) void fetchThreadMessages(selectedThreadId);
  }, [selectedThreadId, fetchThreadMessages]);

  // Supabase Realtime subscription with fallback polling only during disconnect/error/recovery
  useEffect(() => {
    if (!isLivePersisted) return;

    const triggerSync = () => {
      void loadThreads(true);
      const currentThreadId = selectedThreadIdRef.current;
      if (currentThreadId) {
        void fetchThreadMessages(currentThreadId);
      }
    };

    // 1. Supabase Realtime channel for live table updates
    const supabase = createClient();
    const channel = supabase
      .channel("inbox_live_global")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "inbox_messages",
        },
        (payload: any) => {
          const currentThreadId = selectedThreadIdRef.current;
          if (currentThreadId && (payload?.new?.thread_id === currentThreadId || !payload?.new?.thread_id)) {
            void fetchThreadMessages(currentThreadId);
          }
          void loadThreads(true);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "inbox_threads",
        },
        () => {
          void loadThreads(true);
          const currentThreadId = selectedThreadIdRef.current;
          if (currentThreadId) {
            void fetchThreadMessages(currentThreadId);
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          isRealtimeHealthyRef.current = true;
        } else {
          isRealtimeHealthyRef.current = false;
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            triggerSync();
          }
        }
      });

    // 2. Responsive polling fallback: runs ONLY when Realtime is disconnected, errored, or recovering
    let pollIntervalMs = 3000;
    let fallbackTimer: NodeJS.Timeout;

    const cursorPoll = () => {
      if (!isRealtimeHealthyRef.current) {
        if (document.hidden) {
          pollIntervalMs = 15000;
        } else {
          pollIntervalMs = 3000;
          triggerSync();
        }
      } else {
        // While Realtime subscription is healthy, do not poll continuously
        pollIntervalMs = 5000;
      }
      fallbackTimer = setTimeout(cursorPoll, pollIntervalMs);
    };

    fallbackTimer = setTimeout(cursorPoll, pollIntervalMs);

    // Sync upon focus or visibility only if Realtime is degraded
    const handleVisibilityOrFocus = () => {
      if (!document.hidden && !isRealtimeHealthyRef.current) {
        triggerSync();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      isRealtimeHealthyRef.current = false;
      void supabase.removeChannel(channel);
      clearTimeout(fallbackTimer);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [isLivePersisted, fetchThreadMessages, loadThreads]);

  // The phone's own back button returns to the list instead of leaving the inbox.
  useEffect(() => {
    const onBack = () => {
      chatInHistory.current = false;
      if (!isWide()) setView("list");
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  const filteredThreads = useMemo(() => {
    const found = filterInboxThreads(threads, { channel: channelFilter, stage: "all", search: searchQuery });
    if (show === "all") return found;
    return found.filter((t) => t.id === selectedThreadId || (show === "unread" ? t.unreadCount > 0 : t.aiPaused));
  }, [threads, channelFilter, searchQuery, show, selectedThreadId]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) ?? null,
    [threads, selectedThreadId],
  );
  const channels = useMemo(() => [...new Set(threads.map((t) => t.channel))], [threads]);
  const counts = useMemo(
    () => ({
      all: 0,
      unread: threads.filter((t) => t.unreadCount > 0).length,
      yours: threads.filter((t) => t.aiPaused).length,
    }),
    [threads],
  );

  const messageCount = activeThread?.messages.length ?? 0;
  useEffect(() => {
    const box = stream.current;
    if (!box || !messageCount) return;
    const sameThread = scrolledThread.current === selectedThreadId;
    scrolledThread.current = selectedThreadId;
    box.scrollTo({ top: box.scrollHeight, behavior: sameThread ? "smooth" : "auto" });
  }, [messageCount, selectedThreadId, view]);

  useEffect(() => {
    setIsLockOverridden(false);
    setNotice(null);
    setEstimateFailed(false);
  }, [selectedThreadId]);

  useEffect(() => {
    if (activeThread) setAiBotEnabled(!activeThread.aiPaused);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThread?.id, activeThread?.aiPaused]);

  const replyBody = drafts[selectedThreadId] ?? "";
  useEffect(() => {
    const box = composer.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, 160)}px`;
  }, [replyBody, selectedThreadId, view]);

  function handleSelectThread(id: string) {
    setSelectedThreadId(id);
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, unreadCount: 0 } : t)));
    if (!isWide() && !chatInHistory.current) {
      window.history.pushState(null, "", window.location.href);
      chatInHistory.current = true;
    }
    setView("chat");
  }

  function backToList() {
    // Uses up the entry added when the chat was opened, so Back never has to be pressed twice.
    if (chatInHistory.current) window.history.back();
    setView("list");
  }

  async function handleToggleAiBot() {
    if (!activeThread) return;
    const nextState = !aiBotEnabled;
    setAiBotEnabled(nextState);
    try {
      const res = await fetch(`/api/inbox/threads/${activeThread.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiBotEnabled: nextState }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setNotice({ text: nextState ? "J10 is answering this customer again." : "J10 is paused here. You have the conversation." });
      void loadThreads(true);
    } catch {
      if (selectedThreadIdRef.current === activeThread.id) setAiBotEnabled(!nextState);
      setNotice({ text: "That did not save. Try again.", bad: true });
    }
  }

  async function handleStageChange(newStage: InboxDealStage) {
    if (!activeThread) return;
    const before = activeThread;
    const place = (thread: InboxThread) => setThreads((prev) => prev.map((t) => (t.id === thread.id ? { ...t, dealStage: thread.dealStage } : t)));
    place(advanceThreadStage(before, newStage));
    try {
      const res = await fetch(`/api/inbox/threads/${before.id}/stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dealStage: newStage }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setNotice({ text: `Moved to ${STAGE_METADATA[newStage].label}.` });
    } catch {
      place(before);
      setNotice({ text: "The stage did not save. Try again.", bad: true });
    }
  }

  async function handleEstimate(action: "sent" | "stop") {
    if (!activeThread || savingEstimate) return;
    const { id } = activeThread;
    setSavingEstimate(true);
    try {
      const res = await fetch(`/api/inbox/threads/${id}/estimate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error();
      setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, estimate: data.estimate, ...(action === "sent" ? { dealStage: "proposal" as const } : {}) } : t)));
      setEstimateFailed(false);
    } catch {
      setEstimateFailed(true);
    } finally {
      setSavingEstimate(false);
    }
  }

  function handleTyping(value: string) {
    if (!activeThread) return;
    setDrafts((prev) => ({ ...prev, [activeThread.id]: value }));
    const now = Date.now();
    if (value && now - lastTypingPing.current < TYPING_EVERY_MS) return;
    lastTypingPing.current = value ? now : 0;
    void fetch("/api/omnichannel/collision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "heartbeat", threadId: activeThread.id, typingStatus: value ? "typing" : "viewing" }),
    }).catch(() => undefined);
  }

  const lockedByOther = Boolean(activeThread?.lock?.isLocked && !activeThread.lock.isHeldByMe && !isLockOverridden);

  async function handleSendReply() {
    const text = replyBody.trim();
    if (!activeThread || !text || isSending || lockedByOther) return;
    const thread = activeThread;
    setIsSending(true);
    try {
      const res = await fetch("/api/omnichannel/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: thread.id,
          channel: thread.channel,
          recipient: thread.contactIdentifier,
          content: text,
          forceLockOverride: isLockOverridden,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotice({ text: data.error || "The message was not sent.", bad: true });
        return;
      }
      const sent: InboxMessage = {
        id: data.messageId || `msg-${Date.now()}`,
        threadId: thread.id,
        direction: "outbound",
        sender: "agent",
        senderName: "You",
        body: text,
        timestamp: new Date().toISOString(),
        status: "sent",
        channel: thread.channel,
      };
      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id
            ? { ...t, lastMessageSnippet: text, lastMessageTimestamp: sent.timestamp, messages: [...t.messages.filter((m) => m.id !== sent.id), sent] }
            : t,
        ),
      );
      setDrafts((prev) => ({ ...prev, [thread.id]: "" }));
    } catch {
      setNotice({ text: "No connection. Your message is still here, so you can send it again.", bad: true });
    } finally {
      setIsSending(false);
    }
  }

  const firstName = activeThread?.contactName.split(" ")[0] ?? "";

  return (
    <div className={s.shell} data-view={view} data-details={detailsOpen || undefined}>
      <section className={s.list} aria-label="Conversations">
        <header className={s.listHead}>
          <h1>Inbox</h1>
          <label className={s.search}>
            <Search size={16} aria-hidden="true" />
            <input type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search" aria-label="Search conversations" />
          </label>
          <div className={s.filters}>
            <div className={s.tabs} role="group" aria-label="Show">
              {SHOW.map((item) => (
                <button key={item.id} type="button" aria-pressed={show === item.id} onClick={() => setShow(item.id)}>
                  {item.label}
                  {counts[item.id] > 0 && <b>{counts[item.id]}</b>}
                </button>
              ))}
            </div>
            {channels.length > 1 && (
              <select value={channelFilter} onChange={(event) => setChannelFilter(event.target.value as "all" | InboxChannel)} aria-label="Channel">
                <option value="all">All channels</option>
                {channels.map((channel) => <option key={channel} value={channel}>{channelName(channel)}</option>)}
              </select>
            )}
          </div>
        </header>

        <div className={s.rows}>
          {isLoadingThreads ? (
            [0, 1, 2, 3, 4].map((row) => <div key={row} className={s.skeleton} aria-hidden="true"><i /><span /><span /></div>)
          ) : loadFailed ? (
            <div className={s.quiet}>
              <p>Your conversations did not load.</p>
              <button type="button" onClick={() => void loadThreads()}>Try again</button>
            </div>
          ) : filteredThreads.length === 0 ? (
            <div className={s.quiet}>
              {threads.length ? (
                <p>Nothing here.</p>
              ) : (
                <>
                  <J10Buddy mood="wave" size={92} />
                  <h2>No messages yet</h2>
                  <p>When a customer writes to you, the conversation shows up here.</p>
                  <Link href="/dashboard/connections">Connect a channel</Link>
                </>
              )}
            </div>
          ) : (
            filteredThreads.map((thread) => (
              <button key={thread.id} type="button" className={s.row} aria-current={thread.id === selectedThreadId || undefined} data-unread={thread.unreadCount > 0 || undefined} onClick={() => handleSelectThread(thread.id)}>
                <span className={s.avatar}>{initials(thread.contactName)}</span>
                <span className={s.rowText}>
                  <span><strong>{thread.contactName}</strong><time>{when(thread.lastMessageTimestamp)}</time></span>
                  <span><em>{thread.lastMessageSnippet || "New conversation"}</em>{thread.unreadCount > 0 && <b>{thread.unreadCount}</b>}</span>
                  <small>{channelName(thread.channel)}{thread.aiPaused ? " · Needs you" : ""}</small>
                </span>
              </button>
            ))
          )}
        </div>
      </section>

      <section className={s.chat} aria-label="Conversation">
        {activeThread ? (
          <>
            <header className={s.chatHead}>
              <button type="button" className={s.back} onClick={backToList} aria-label="Back to conversations"><ArrowLeft size={20} /></button>
              <button
                type="button"
                className={s.who}
                onClick={() => (isWide() ? setDetailsOpen(true) : setView("details"))}
              >
                <strong>{activeThread.contactName}</strong>
                <small>{channelName(activeThread.channel)}</small>
              </button>
              <button type="button" role="switch" aria-checked={aiBotEnabled} className={s.ai} onClick={handleToggleAiBot} title={aiBotEnabled ? "J10 answers this customer. Click to take over." : "You answer this customer. Click to let J10 answer."}>
                <J10Face size={26} mood={aiBotEnabled ? "friendly" : "focused"} />
                <span>{aiBotEnabled ? "J10 is answering" : "J10 is paused"}</span>
                <i />
              </button>
              <button type="button" className={s.infoButton} onClick={() => (isWide() ? setDetailsOpen((open) => !open) : setView("details"))} aria-label="Customer details" aria-pressed={detailsOpen}><Info size={19} /></button>
            </header>

            {lockedByOther && (
              <div className={s.strip} role="status">
                <span>{activeThread.lock?.lockedByUserName || "A teammate"} is replying right now.</span>
                <button type="button" onClick={() => setIsLockOverridden(true)}>Reply anyway</button>
              </div>
            )}

            <div className={s.stream} ref={stream} role="log" aria-label="Messages">
              {activeThread.messages.map((message, index) => {
                const previous = activeThread.messages[index - 1];
                const newDay = !previous || day(previous.timestamp) !== day(message.timestamp);
                const inbound = message.direction === "inbound";
                const byAI = !inbound && isFromAI(message);
                const lastOfRun = activeThread.messages[index + 1]?.direction !== message.direction;
                return (
                  <div key={message.id} className={s.item}>
                    {newDay && <p className={s.day}>{day(message.timestamp)}</p>}
                    <div className={s.message} data-out={!inbound || undefined} data-ai={byAI || undefined}>
                      <div className={s.bubble}>
                        {message.body}
                        {message.metadata?.stripeCheckoutUrl && (
                          <span className={s.card}>
                            <b>{message.metadata.productName}</b>
                            <b>${message.metadata.amount?.toLocaleString()}</b>
                            <a href={message.metadata.stripeCheckoutUrl} target="_blank" rel="noopener noreferrer">Open payment page</a>
                          </span>
                        )}
                        {message.metadata?.leadFormDetails && (
                          <dl className={s.card}>
                            {Object.entries(message.metadata.leadFormDetails).map(([key, value]) => (
                              <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>
                            ))}
                          </dl>
                        )}
                      </div>
                      {(lastOfRun || message.status === "failed") && (
                        <small className={s.meta} data-bad={message.status === "failed" || undefined}>
                          {byAI && <J10Face size={18} />}
                          {byAI ? "J10 · " : ""}{message.status === "failed" ? "Not delivered" : clock(message.timestamp)}
                        </small>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <footer className={s.composer}>
              {activeThread.channel === "webchat" && <p className={s.notice} data-quiet>They see your reply while your website is open. If they left, call or email them.</p>}
              {notice && (
                <p className={s.notice} data-bad={notice.bad || undefined} role={notice.bad ? "alert" : "status"}>
                  {notice.text}
                  <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss"><X size={15} /></button>
                </p>
              )}
              <form onSubmit={(event) => { event.preventDefault(); void handleSendReply(); }}>
                <textarea
                  ref={composer}
                  rows={1}
                  value={replyBody}
                  onChange={(event) => handleTyping(event.target.value)}
                  onKeyDown={(event) => {
                    // On a phone, Enter makes a new line and the button sends.
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && isWide()) {
                      event.preventDefault();
                      void handleSendReply();
                    }
                  }}
                  placeholder={`Message ${firstName}`}
                  aria-label={`Message ${activeThread.contactName}`}
                />
                <button type="submit" disabled={isSending || !replyBody.trim() || lockedByOther} aria-label="Send" data-busy={isSending || undefined}><ArrowUp size={19} strokeWidth={2.4} /></button>
              </form>
            </footer>
          </>
        ) : (
          !isLoadingThreads && threads.length > 0 && <div className={s.quiet}><p>Pick a conversation to read it.</p></div>
        )}
      </section>

      {activeThread && (
        <aside className={s.details} aria-label="Customer details">
          <header>
            <button type="button" className={s.back} onClick={() => setView("chat")} aria-label="Back to conversation"><ArrowLeft size={20} /></button>
            <h2>Details</h2>
            <button type="button" className={s.close} onClick={() => setDetailsOpen(false)} aria-label="Close details"><X size={18} /></button>
          </header>
          <div className={s.person}>
            <span className={s.avatar}>{initials(activeThread.contactName)}</span>
            <strong>{activeThread.contactName}</strong>
            {activeThread.company && activeThread.company !== activeThread.contactName && <small>{activeThread.company}</small>}
            {isPhone(activeThread.contactIdentifier) && ["whatsapp", "sms", "webchat"].includes(activeThread.channel) && (
              <a href={`tel:${activeThread.contactIdentifier.replace(/[^\d+]/g, "")}`}><Phone size={15} /> Call</a>
            )}
          </div>
          <dl className={s.facts}>
            <div><dt>Contact</dt><dd>{activeThread.contactIdentifier || "Not given"}</dd></div>
            <div><dt>Came from</dt><dd>{channelName(activeThread.channel)}</dd></div>
            <div>
              <dt><label htmlFor="inbox-stage">Stage</label></dt>
              <dd>
                <select id="inbox-stage" value={activeThread.dealStage} onChange={(event) => void handleStageChange(event.target.value as InboxDealStage)}>
                  {Object.entries(STAGE_METADATA).map(([id, stage]) => <option key={id} value={id}>{stage.label}</option>)}
                </select>
              </dd>
            </div>
          </dl>
          {ESTIMATE_CHANNELS.includes(activeThread.channel) && (
            <div className={s.estimate}>
              {activeThread.estimate?.status === "open" ? (
                <>
                  <p><strong>Waiting on your estimate</strong>{META_CHANNELS.includes(activeThread.channel) ? "J10 reminds you" : "J10 checks in"} on {day(new Date(Date.parse(activeThread.estimate.sentAt) + 2 * DAY).toISOString())} and {day(new Date(Date.parse(activeThread.estimate.sentAt) + 5 * DAY).toISOString())}, unless they answer first.</p>
                  <button type="button" disabled={savingEstimate} onClick={() => void handleEstimate("stop")}>Stop</button>
                </>
              ) : (
                <>
                  <p>{activeThread.estimate?.status === "answered" && <strong>They answered your estimate</strong>}{META_CHANNELS.includes(activeThread.channel) ? `J10 reminds you after 2 and 5 days. ${channelName(activeThread.channel)} does not let it write first.` : "J10 checks in after 2 and 5 days, and stops when they answer."}</p>
                  <button type="button" disabled={savingEstimate} onClick={() => void handleEstimate("sent")}>I sent an estimate</button>
                </>
              )}
              {estimateFailed && <small role="alert">That did not save. Try again.</small>}
            </div>
          )}
          <Link href="/dashboard/crm" className={s.more}>Open in Lead Center</Link>
        </aside>
      )}
    </div>
  );
}
