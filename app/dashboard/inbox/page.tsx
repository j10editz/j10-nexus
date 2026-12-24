"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import {
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  DollarSign,
  ExternalLink,
  Filter,
  Globe,
  Inbox as InboxIcon,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  User,
  Users,
  Zap,
} from "lucide-react";

import {
  advanceThreadStage,
  appendThreadReply,
  buildWhatsAppReplyLink,
  CHANNEL_METADATA,
  filterInboxThreads,
  generateAICopilotDraft,
  STAGE_METADATA,
} from "@/lib/inbox/service";
import type {
  InboxChannel,
  InboxDealStage,
  InboxMessage,
  InboxThread,
} from "@/types/inbox";

export default function UnifiedInboxPage() {
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string>("");
  const [isSandboxDemo, setIsSandboxDemo] = useState(false);
  const [channelFilter, setChannelFilter] = useState<"all" | InboxChannel>("all");
  const [stageFilter, setStageFilter] = useState<"all" | InboxDealStage>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [isLivePersisted, setIsLivePersisted] = useState(false);
  const [isLoadingThreads, setIsLoadingThreads] = useState(true);

  // Omnichannel states
  const [slaFilter, setSlaFilter] = useState<"all" | "warning" | "breached">("all");
  const [dispatchChannel, setDispatchChannel] = useState<InboxChannel>("whatsapp");
  const [isLockOverridden, setIsLockOverridden] = useState(false);

  // Message reply composer state
  const [replyBody, setReplyBody] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [statusNotice, setStatusNotice] = useState("");

  // Setter CRM reference sidebar states
  const [aiBotEnabled, setAiBotEnabled] = useState(true);
  const [contactNotes, setContactNotes] = useState("");
  const [contactTags, setContactTags] = useState<string[]>(["Inbound Lead"]);
  const [newTagInput, setNewTagInput] = useState("");

  // Stripe checkout generator state inside drawer
  const [stripeAmount, setStripeAmount] = useState<number>(4800);
  const [stripeProduct, setStripeProduct] = useState("Enterprise AI Rollout");
  const [generatingStripe, setGeneratingStripe] = useState(false);
  const [generatingInvite, setGeneratingInvite] = useState(false);

  // Auto-scroll anchor ref for active chat stream
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const selectedThreadIdRef = useRef<string>(selectedThreadId);
  const isRealtimeHealthyRef = useRef<boolean>(false);

  useEffect(() => {
    selectedThreadIdRef.current = selectedThreadId;
  }, [selectedThreadId]);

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

  // Fetch persistent threads from API without wiping existing messages
  const loadThreads = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingThreads(true);
    try {
      const res = await fetch("/api/inbox/threads", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.threads)) {
          setThreads((prev) => {
            return data.threads.map((newThread: any) => {
              const existing = prev.find((t) => t.id === newThread.id);
              return {
                ...newThread,
                messages:
                  existing && existing.messages && existing.messages.length > 0
                    ? existing.messages
                    : newThread.messages || [],
              };
            });
          });
          setIsLivePersisted(true);
          setIsSandboxDemo(false);
          if (data.threads.length > 0) {
            setSelectedThreadId((curr) => {
              const valid = curr && data.threads.some((t: any) => t.id === curr);
              const target = valid ? curr : data.threads[0].id;
              void fetchThreadMessages(target);
              return target;
            });
          } else {
            setSelectedThreadId("");
          }
          return;
        }
      }
    } catch {
      // In offline or pre-migration mode, maintain honest empty state
    } finally {
      if (!silent) setIsLoadingThreads(false);
    }
  }, [fetchThreadMessages]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  // Immediately load messages when selected thread changes
  useEffect(() => {
    if (selectedThreadId) {
      void fetchThreadMessages(selectedThreadId);
    }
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

  const filteredThreads = useMemo(() => {
    let result = filterInboxThreads(threads, {
      channel: channelFilter,
      stage: stageFilter,
      search: searchQuery,
      priorityOnly,
    });
    if (slaFilter === "breached") {
      result = result.filter((t) => t.slaStatus === "breached");
    } else if (slaFilter === "warning") {
      result = result.filter((t) => t.slaStatus === "warning");
    }
    return result;
  }, [threads, channelFilter, stageFilter, searchQuery, priorityOnly, slaFilter]);

  const activeThread = useMemo(() => {
    if (filteredThreads.length === 0) return null;
    const match = filteredThreads.find((t) => t.id === selectedThreadId);
    return match || filteredThreads[0] || null;
  }, [filteredThreads, selectedThreadId]);

  // Auto-scroll to bottom of conversation whenever thread or messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeThread?.messages?.length, selectedThreadId]);

  useEffect(() => {
    if (activeThread?.channel) {
      setDispatchChannel(activeThread.channel);
      setIsLockOverridden(false);
    }
  }, [activeThread?.id, activeThread?.channel]);

  // Sync AI bot status from active thread metadata (Requirement 8: operator resume control)
  useEffect(() => {
    if (activeThread) {
      setAiBotEnabled(!activeThread.aiPaused);
    }
  }, [activeThread?.id, activeThread?.aiPaused]);

  const handleToggleAiBot = async () => {
    if (!activeThread?.id) return;
    const nextState = !aiBotEnabled;
    setAiBotEnabled(nextState);
    try {
      const res = await fetch(`/api/inbox/threads/${activeThread.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ aiBotEnabled: nextState }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      void loadThreads(true);
    } catch (err) {
      setAiBotEnabled(!nextState);
      console.error("Failed to toggle AI bot status:", err);
    }
  };

  const totalUnread = useMemo(() => {
    return threads.reduce((sum, t) => sum + t.unreadCount, 0);
  }, [threads]);

  const totalPipelineValue = useMemo(() => {
    return threads.reduce((sum, t) => sum + t.estimatedValue, 0);
  }, [threads]);

  const channelCounts = useMemo(() => {
    const counts: Record<string, number> = { all: threads.length };
    for (const t of threads) {
      counts[t.channel] = (counts[t.channel] || 0) + 1;
    }
    return counts;
  }, [threads]);

  function handleSelectThread(id: string) {
    setSelectedThreadId(id);
    setThreads((prev) =>
      prev.map((t) => (t.id === id ? { ...t, unreadCount: 0 } : t)),
    );
  }

  async function handleStageChange(newStage: InboxDealStage) {
    if (!activeThread) return;
    const updated = advanceThreadStage(activeThread, newStage);
    setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setStatusNotice(`Deal stage advanced to ${STAGE_METADATA[newStage].label}`);
    setTimeout(() => setStatusNotice(""), 3500);

    if (isLivePersisted) {
      try {
        await fetch(`/api/inbox/threads/${activeThread.id}/stage`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dealStage: newStage }),
        });
      } catch (err) {
        console.warn("Failed to persist stage change to server:", err);
      }
    }
  }

  async function handleSendReply() {
    if (!activeThread || !replyBody.trim()) return;

    // Collision Check: If locked by another user and not overridden, abort
    if (
      activeThread.lock?.isLocked &&
      !activeThread.lock?.isHeldByMe &&
      !isLockOverridden
    ) {
      setStatusNotice(
        `Collision Prevented: Thread is currently locked by ${activeThread.lock.lockedByUserName || "another operator"}. Click Override Lock to proceed.`,
      );
      return;
    }

    setIsSending(true);
    const textToSend = replyBody.trim();
    const targetChannel = dispatchChannel || activeThread.channel;

    try {
      if (isLivePersisted) {
        const res = await fetch("/api/omnichannel/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            threadId: activeThread.id,
            channel: targetChannel,
            recipient: activeThread.contactIdentifier,
            content: textToSend,
            forceLockOverride: isLockOverridden,
          }),
        });

        const data = await res.json();
        if (res.status === 409) {
          setStatusNotice(data.error || "Collision lock conflict.");
          return;
        }

        if (data.success) {
          const newMsg: InboxMessage = {
            id: data.messageId || `msg-${Date.now()}`,
            threadId: activeThread.id,
            direction: "outbound",
            sender: "agent",
            senderName: "You",
            body: textToSend,
            timestamp: new Date().toISOString(),
            status: "sent",
            channel: targetChannel,
          };

          setThreads((prev) =>
            prev.map((t) =>
              t.id === activeThread.id
                ? {
                    ...t,
                    lastMessageSnippet: textToSend,
                    lastMessageTimestamp: newMsg.timestamp,
                    messages: [...t.messages, newMsg],
                    slaStatus: "healthy",
                  }
                : t,
            ),
          );
          setReplyBody("");
          setStatusNotice(
            `Message dispatched via ${CHANNEL_METADATA[targetChannel].label}`,
          );
          setTimeout(() => setStatusNotice(""), 3000);
          return;
        }

        setStatusNotice(data.error || "The message was not sent.");
        return;
      }

      const updated = appendThreadReply(activeThread, {
        threadId: activeThread.id,
        body: textToSend,
        agentName: "You",
      });

      setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setReplyBody("");
      setStatusNotice(`Message dispatched via ${CHANNEL_METADATA[targetChannel].label}`);
      setTimeout(() => setStatusNotice(""), 3000);
    } finally {
      setIsSending(false);
    }
  }

  async function handleGenerateStripeLink() {
    if (!activeThread) return;

    setGeneratingStripe(true);
    try {
      const response = await fetch("/api/commerce/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: "custom-inbox-order",
          title: stripeProduct,
          amount: stripeAmount,
          threadId: activeThread.id,
          customerPhone: activeThread.contactIdentifier,
          customerName: activeThread.contactName,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.checkoutUrl) {
        alert(data.error || "Failed to generate Stripe checkout session. Please verify Stripe configuration.");
        return;
      }

      const checkoutUrl = data.checkoutUrl;
      const paymentMessage = `Here is your official Stripe checkout link for ${stripeProduct} ($${stripeAmount.toLocaleString()} USD):\n${checkoutUrl}`;

      if (isLivePersisted) {
        const msgRes = await fetch(`/api/inbox/threads/${activeThread.id}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            body: paymentMessage,
            direction: "outbound",
            agentName: "Stripe Billing Hub",
            stripePayment: {
              amount: stripeAmount,
              productName: stripeProduct,
              checkoutUrl,
            },
          }),
        });
        const msgData = await msgRes.json();
        if (msgData.success && msgData.message) {
          setThreads((prev) =>
            prev.map((t) =>
              t.id === activeThread.id
                ? {
                    ...t,
                    lastMessageSnippet: paymentMessage,
                    lastMessageTimestamp: msgData.message.timestamp,
                    messages: [...t.messages, msgData.message],
                  }
                : t,
            ),
          );
          setStatusNotice(
            `Stripe checkout record persisted and attached ($${stripeAmount.toLocaleString()})`,
          );
          setTimeout(() => setStatusNotice(""), 4000);
          return;
        }

        setStatusNotice(msgData.error || "The payment link was created but not sent.");
        return;
      }

      const updated = appendThreadReply(activeThread, {
        threadId: activeThread.id,
        body: paymentMessage,
        agentName: "Stripe Billing Hub",
        stripePayment: {
          amount: stripeAmount,
          productName: stripeProduct,
          checkoutUrl,
        },
      });

      setThreads((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setStatusNotice(`Stripe checkout link generated and attached ($${stripeAmount.toLocaleString()})`);
      setTimeout(() => setStatusNotice(""), 4000);
    } catch {
      setStatusNotice("Failed to generate checkout link");
    } finally {
      setGeneratingStripe(false);
    }
  }

  async function handleSendGroupInvite() {
    if (!activeThread) return;
    setGeneratingInvite(true);
    try {
      const res = await fetch("/api/telegram/group-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: activeThread.id,
          chatId: activeThread.contactIdentifier,
          customerName: activeThread.contactName,
          sendDirectly: true,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setStatusNotice("VIP Client Group single-use join link dispatched to customer!");
        setTimeout(() => setStatusNotice(""), 4000);
        void fetchThreadMessages(activeThread.id);
      } else {
        setStatusNotice(data.error || "Failed to generate group invite.");
      }
    } catch {
      setStatusNotice("Failed to send group invite.");
    } finally {
      setGeneratingInvite(false);
    }
  }

  function handleApplyAiDraft(
    objective: "payment_request" | "deal_follow_up" | "objection_handling",
  ) {
    if (!activeThread) return;
    const draft = generateAICopilotDraft(activeThread, objective);
    setReplyBody(draft);
  }

  return (
    <div className="j10-inbox-shell flex h-[calc(100dvh-72px)] flex-col text-white">
      {/* Top Command Bar */}
      <div className="j10-inbox-summary flex flex-wrap items-center justify-between gap-4 px-6 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-500/20 bg-blue-500/10 text-blue-400">
            <InboxIcon size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold text-white">
                Unified Omnichannel Inbox
              </h1>
              {isSandboxDemo ? (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  SANDBOX DEMO MODE
                </span>
              ) : isLivePersisted ? (
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                  LIVE WORKSPACE PERSISTED
                </span>
              ) : (
                <span className="rounded-full border border-blue-500/30 bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-300">
                  WORKSPACE DESK
                </span>
              )}
            </div>
            <p className="text-xs text-white/50">
              Every customer conversation in one organized workspace.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-6 sm:flex">
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-white/40">Active Threads</p>
              <p className="text-xs font-semibold text-white">{threads.length} conversations</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-white/40">Unread</p>
              <p className="text-xs font-semibold text-amber-400">{totalUnread} urgent</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-white/40">Pipeline in Desk</p>
              <p className="text-xs font-semibold text-emerald-400">
                ${totalPipelineValue.toLocaleString()} USD
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadThreads()}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 text-xs text-white/70 transition hover:bg-white/[0.08] hover:text-white"
          >
            <RefreshCw size={13} className={isLoadingThreads ? "animate-spin" : ""} />
            Refresh
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="flex items-center justify-between border-b border-emerald-500/20 bg-emerald-500/10 px-6 py-2 text-xs font-medium text-emerald-300">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={14} />
            {statusNotice}
          </span>
          <button
            type="button"
            onClick={() => setStatusNotice("")}
            className="text-white/40 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main 3-Column Split Desk */}
      <div className="j10-inbox-grid grid flex-1 min-h-0 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* ========================================================================= */}
        {/* COLUMN 1: Threads Navigator (3.5 cols)                                   */}
        {/* ========================================================================= */}
        <div className="j10-inbox-threads flex h-full min-h-0 flex-col overflow-hidden lg:col-span-4 xl:col-span-3">
          {/* Channel Selector Tabs */}
          <div className="border-b border-white/[0.08] p-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "whatsapp", label: "WhatsApp" },
                  { id: "telegram", label: "Telegram" },
                  { id: "instagram", label: "Instagram" },
                  { id: "messenger", label: "Messenger" },
                  { id: "webchat", label: "Web Chat" },
                  { id: "email", label: "Email" },
                  { id: "sms", label: "SMS" },
                  { id: "whatsapp_group", label: "Groups" },
                  { id: "crm", label: "CRM" },
                ] as const
              ).map((tab) => {
                const count = channelCounts[tab.id] ?? 0;
                const isSelected = channelFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setChannelFilter(tab.id as any)}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-center text-xs font-medium transition ${
                      isSelected
                        ? "bg-white/20 text-white shadow-sm ring-1 ring-white/30"
                        : "bg-white/[0.03] text-white/50 hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        count > 0 ? "bg-emerald-500/20 text-emerald-400" : "bg-white/5 text-white/30"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative mt-2.5">
              <Search
                size={14}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/30"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search contact, company, snippet..."
                className="w-full rounded-lg border border-white/[0.08] bg-white/[0.03] py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-white/30 focus:border-blue-500/50 focus:outline-none"
              />
            </div>

            {/* Stage and SLA Quick Filters */}
            <div className="mt-2.5 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <select
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value as any)}
                  className="rounded-md border border-white/[0.08] bg-black/50 px-2 py-1 text-[11px] text-white/70 focus:outline-none"
                >
                  <option value="all">All Stages</option>
                  <option value="lead">Lead</option>
                  <option value="qualified">Qualified</option>
                  <option value="proposal">Proposal</option>
                  <option value="won">Closed Won</option>
                  <option value="churned">Churned</option>
                </select>

                <select
                  value={slaFilter}
                  onChange={(e) => setSlaFilter(e.target.value as any)}
                  className="rounded-md border border-white/[0.08] bg-black/50 px-2 py-1 text-[11px] text-white/70 focus:outline-none"
                >
                  <option value="all">All SLAs</option>
                  <option value="warning">SLA Warning</option>
                  <option value="breached">SLA Breached</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setPriorityOnly(!priorityOnly)}
                className={`rounded-md px-2 py-1 text-[11px] transition ${
                  priorityOnly
                    ? "border border-amber-500/30 bg-amber-500/15 text-amber-300"
                    : "text-white/40 hover:text-white"
                }`}
              >
                Priority
              </button>
            </div>
          </div>

          {/* Threads List */}
          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04]">
            {isLoadingThreads ? (
              <div className="flex flex-col items-center justify-center p-8 text-center text-xs text-white/40">
                <RefreshCw size={18} className="mb-2 animate-spin text-blue-400" />
                <p>Loading workspace threads...</p>
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-6 text-center">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/[0.04] text-white/40">
                  <InboxIcon size={20} />
                </div>
                <p className="text-xs font-semibold text-white/80">No Active Conversations</p>
                <p className="mt-1 max-w-xs text-[11px] text-white/40">
                  Inbound WhatsApp messages, website form leads, and CRM inquiries will appear here automatically for this workspace.
                </p>

              </div>
            ) : (
              filteredThreads.map((thread) => {
                const isSelected = thread.id === selectedThreadId;
                const channelMeta = CHANNEL_METADATA[thread.channel] || CHANNEL_METADATA.whatsapp;
                const stageMeta = STAGE_METADATA[thread.dealStage] || STAGE_METADATA.lead;

                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => handleSelectThread(thread.id)}
                    className={`group flex w-full flex-col gap-1.5 p-3.5 text-left transition ${
                      isSelected
                        ? "bg-white/[0.07] border-l-2 border-l-blue-500"
                        : "hover:bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[11px] font-semibold text-white">
                          {thread.contactName
                            .split(" ")
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join("")}
                        </div>
                        <span className="truncate text-xs font-semibold text-white">
                          {thread.contactName}
                        </span>
                        {thread.unreadCount > 0 && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                        )}
                      </div>

                      <span className="shrink-0 text-[10px] text-white/40">
                        {new Date(thread.lastMessageTimestamp).toLocaleTimeString(
                          [],
                          { hour: "2-digit", minute: "2-digit" },
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-white/50">
                      <span className="truncate">{thread.company || "Direct Inbound"}</span>
                      <span>•</span>
                      <span className="shrink-0 font-medium text-emerald-400">
                        ${thread.estimatedValue.toLocaleString()}
                      </span>
                    </div>

                    <p className="line-clamp-2 text-xs text-white/70">
                      {thread.lastMessageSnippet}
                    </p>

                    <div className="mt-1 flex items-center justify-between gap-1 pt-1">
                      <div className="flex items-center gap-1">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium border ${channelMeta.badgeClass}`}
                        >
                          {channelMeta.label.split(" ")[0]}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium border ${stageMeta.badgeClass}`}
                        >
                          {stageMeta.label}
                        </span>
                        {thread.aiPaused && (
                          <span className="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            AI paused
                          </span>
                        )}
                      </div>

                      {thread.slaStatus === "breached" && (
                        <span className="rounded border border-rose-500/30 bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300">
                          SLA Breached
                        </span>
                      )}
                      {thread.slaStatus === "warning" && (
                        <span className="rounded border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                          Warning ({thread.slaMinutesRemaining ?? 0}m)
                        </span>
                      )}
                      {thread.slaStatus === "healthy" && (
                        <span className="rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] text-emerald-400">
                          SLA OK
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* COLUMN 2: Active Chat Conversation (5.5 cols)                            */}
        {/* ========================================================================= */}
        <div className="j10-inbox-conversation flex h-full min-h-0 flex-col overflow-hidden lg:col-span-5 xl:col-span-6">
          {activeThread ? (
            <>
              {/* Active Thread Header */}
              <div className="shrink-0 flex items-center justify-between border-b border-white/[0.08] bg-[#0E0F12] px-5 py-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-500/10 text-xs font-bold text-blue-400">
                    {activeThread.contactName
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-semibold text-white">
                        {activeThread.contactName}
                      </h2>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          CHANNEL_METADATA[activeThread.channel].badgeClass
                        }`}
                      >
                        {CHANNEL_METADATA[activeThread.channel].label}
                      </span>
                    </div>
                    <p className="text-xs text-white/40">
                      {activeThread.company} • {activeThread.contactIdentifier}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeThread.channel === "telegram" ? (
                    <a
                      href={
                        activeThread.contactIdentifier.startsWith("@")
                          ? `https://t.me/${activeThread.contactIdentifier.slice(1)}`
                          : "https://t.me/j10_nexus_leads_bot"
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-7 items-center gap-1 rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 text-[11px] font-medium text-sky-400 transition hover:bg-sky-500/20"
                    >
                      <Send size={12} />
                      Telegram Open
                      <ExternalLink size={10} />
                    </a>
                  ) : (
                    <a
                      href={buildWhatsAppReplyLink(
                        activeThread.contactIdentifier,
                        `Hello ${activeThread.contactName}, following up from J10 NEXUS regarding your inquiry.`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-7 items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-400 transition hover:bg-emerald-500/20"
                    >
                      <Phone size={12} />
                      WhatsApp Open
                      <ExternalLink size={10} />
                    </a>
                  )}
                </div>
              </div>

              {/* Collision Alert Banner */}
              {activeThread.lock?.isLocked && !activeThread.lock?.isHeldByMe && (
                <div className="shrink-0 flex items-center justify-between border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-300">
                  <div className="flex items-center gap-2">
                    <ShieldAlert size={15} className="text-amber-400 shrink-0" />
                    <span>
                      Collision Warning: {activeThread.lock.lockedByUserName || "Another operator"} holds active lease on this conversation.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsLockOverridden(!isLockOverridden)}
                    className="rounded border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-500/30"
                  >
                    {isLockOverridden ? "Lock Overridden" : "Override Lock"}
                  </button>
                </div>
              )}

              {/* Message Stream */}
              <div className="flex-1 min-h-0 space-y-4 overflow-y-auto p-4 sm:p-5">
                <div className="text-center">
                  <span className="rounded-full border border-white/[0.06] bg-white/[0.02] px-3 py-1 text-[10px] uppercase tracking-wider text-white/40">
                    Channel Inception: {CHANNEL_METADATA[activeThread.channel].label}
                  </span>
                </div>

                {activeThread.messages.map((msg) => {
                  const isInbound = msg.direction === "inbound";

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isInbound ? "items-start" : "items-end"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-[10px] text-white/40">
                        <span>{msg.senderName}</span>
                        <span>•</span>
                        <span>
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>

                      <div
                        className={`max-w-[82%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                          isInbound
                            ? "border border-white/[0.08] bg-[#14151B] text-white/90 rounded-tl-sm"
                            : "border border-blue-500/30 bg-gradient-to-br from-blue-600/30 via-indigo-600/20 to-blue-500/10 text-white rounded-tr-sm"
                        }`}
                      >
                        <p className="whitespace-pre-line">{msg.body}</p>

                        {/* Interactive Stripe Payment Card inside Message */}
                        {msg.metadata?.stripeCheckoutUrl && (
                          <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-left">
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                                <CreditCard size={13} />
                                Stripe Checkout Generated
                              </span>
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                                ${msg.metadata.amount?.toLocaleString()} USD
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-white/60">
                              Product: {msg.metadata.productName}
                            </p>
                            <div className="mt-2.5 flex items-center gap-2">
                              <a
                                href={msg.metadata.stripeCheckoutUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1 text-[11px] font-medium text-black transition hover:bg-emerald-400"
                              >
                                Complete Payment
                                <ExternalLink size={11} />
                              </a>
                            </div>
                          </div>
                        )}

                        {/* Lead Form Details Metadata */}
                        {msg.metadata?.leadFormDetails && (
                          <div className="mt-3 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3 text-left">
                            <p className="text-[11px] font-semibold text-cyan-300">
                              Submitted Funnel Data:
                            </p>
                            <div className="mt-1.5 space-y-1 text-[11px] text-white/70">
                              {Object.entries(msg.metadata.leadFormDetails).map(
                                ([k, v]) => (
                                  <div key={k} className="flex justify-between gap-2">
                                    <span className="text-white/40">{k}:</span>
                                    <span className="font-medium text-white/90">
                                      {v}
                                    </span>
                                  </div>
                                ),
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* AI Draft Quick Actions */}
              <div className="shrink-0 flex flex-wrap items-center gap-1.5 border-t border-white/[0.08] bg-[#0E0F12] px-4 py-2">
                <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-white/40">
                  <Sparkles size={11} className="text-blue-400" />
                  AI Copilot:
                </span>
                <button
                  type="button"
                  onClick={() => handleApplyAiDraft("payment_request")}
                  className="rounded border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                >
                  Send Payment Request
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyAiDraft("deal_follow_up")}
                  className="rounded border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                >
                  Pipeline Follow-Up
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyAiDraft("objection_handling")}
                  className="rounded border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                >
                  Enterprise Security FAQ
                </button>
              </div>

              {/* Composer Input */}
              <div className="shrink-0 border-t border-white/[0.08] bg-[#0A0B0E] p-3.5">
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2 focus-within:border-blue-500/50">
                  <div className="mb-2 flex items-center justify-between border-b border-white/[0.06] pb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] uppercase tracking-wider text-white/40">
                        Dispatch Channel:
                      </span>
                      <select
                        value={dispatchChannel}
                        onChange={(e) => setDispatchChannel(e.target.value as any)}
                        className="rounded border border-white/[0.08] bg-black/60 px-2 py-0.5 text-[11px] text-white/80 focus:outline-none"
                      >
                        <option value="whatsapp">WhatsApp Business</option>
                        <option value="telegram">Telegram Bot</option>
                        <option value="email">Email Inbound</option>
                        <option value="sms">SMS Priority</option>
                        <option value="webchat">Live Web Chat</option>
                        <option value="instagram">Instagram Direct</option>
                        <option value="messenger">Facebook Messenger</option>
                        <option value="whatsapp_group">WhatsApp Group</option>
                        <option value="crm">CRM Direct Desk</option>
                      </select>
                    </div>

                    {activeThread.lock?.isLocked && !activeThread.lock?.isHeldByMe && !isLockOverridden && (
                      <span className="text-[10px] font-medium text-amber-400">
                        Lock Active (Override required)
                      </span>
                    )}
                  </div>

                  <textarea
                    rows={3}
                    value={replyBody}
                    onChange={(e) => {
                      setReplyBody(e.target.value);
                      if (activeThread?.id) {
                        void fetch("/api/omnichannel/collision", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            action: "heartbeat",
                            threadId: activeThread.id,
                            typingStatus: e.target.value.length > 0 ? "typing" : "viewing",
                          }),
                        });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendReply();
                      }
                    }}
                    placeholder={`Reply to ${activeThread.contactName} via ${
                      CHANNEL_METADATA[dispatchChannel || activeThread.channel]?.label || "Omnichannel"
                    }... (Press Enter to dispatch)`}
                    className="w-full resize-none bg-transparent text-xs text-white placeholder:text-white/30 focus:outline-none"
                  />

                  <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-2">
                    <span className="text-[10px] text-white/40">
                      Assigned Agent: {activeThread.assignedSpecialist}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSendReply}
                        disabled={
                          isSending ||
                          !replyBody.trim() ||
                          (Boolean(activeThread.lock?.isLocked) &&
                            !activeThread.lock?.isHeldByMe &&
                            !isLockOverridden)
                        }
                        className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-500 disabled:opacity-40"
                      >
                        <Send size={13} />
                        {isSending
                          ? "Dispatching..."
                          : `Dispatch via ${(CHANNEL_METADATA[dispatchChannel || activeThread.channel]?.label || "").split(" ")[0]}`}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-xs text-white/40">
              <InboxIcon className="w-10 h-10 mb-3 opacity-40 text-zinc-500" />
              <p className="font-semibold text-sm text-zinc-300">No conversation selected</p>
              <p className="mt-1 text-zinc-500 max-w-xs">
                {channelFilter === "all"
                  ? "Select a conversation from the left to view messages and dispatch replies."
                  : `There are currently no active conversations in the ${CHANNEL_METADATA[channelFilter]?.label || channelFilter} channel.`}
              </p>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* COLUMN 3: Deal Stage & Instant Stripe Drawer (3 cols)                    */}
        {/* ========================================================================= */}
        <div className="j10-inbox-details flex h-full min-h-0 flex-col overflow-y-auto p-4 lg:col-span-3 xl:col-span-3">
          {activeThread ? (
            <div className="space-y-5">
              {/* Detalles del contacto Header (Matches Setter CRM reference) */}
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4">
                <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                  <span className="text-xs font-semibold text-white">
                    Customer details
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      CHANNEL_METADATA[activeThread.channel].badgeClass
                    }`}
                  >
                    {CHANNEL_METADATA[activeThread.channel].label}
                  </span>
                </div>

                <div className="mt-4 flex flex-col items-center text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-500/20 text-base font-bold text-indigo-300 ring-2 ring-indigo-500/30">
                    {activeThread.contactName
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-white">
                    {activeThread.contactName}
                  </h3>
                  <p className="text-xs text-white/50">{activeThread.contactIdentifier}</p>
                </div>

                {/* AGENTE IA Toggle Button */}
                <div className="mt-4 rounded-lg border border-white/[0.06] bg-black/40 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-white/80">
                      <Bot size={14} className="text-blue-400" />
                      J10 Operator
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        aiBotEnabled
                          ? "bg-emerald-500/20 text-emerald-400"
                          : "bg-white/10 text-white/40"
                      }`}
                    >
                      {aiBotEnabled ? "ON" : "OFF"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleAiBot}
                    className="mt-2 w-full rounded-md border border-white/[0.08] bg-white/[0.04] py-1 text-xs font-medium text-white/70 transition hover:bg-white/[0.08] hover:text-white"
                  >
                    {aiBotEnabled ? "Pause operator" : "Activate operator"}
                  </button>
                </div>

                {/* ETIQUETAS */}
                <div className="mt-4 border-t border-white/[0.06] pt-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    TAGS
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {contactTags.map((tag) => (
                      <span
                        key={tag}
                        className="flex items-center gap-1 rounded-md bg-white/[0.06] px-2 py-0.5 text-[11px] text-white/80"
                      >
                        {tag}
                        <button
                          type="button"
                          onClick={() => setContactTags(contactTags.filter((t) => t !== tag))}
                          className="text-white/40 hover:text-white"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-1">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      placeholder="Add a tag..."
                      className="w-full rounded border border-white/[0.08] bg-black/40 px-2 py-1 text-[11px] text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (newTagInput.trim()) {
                          setContactTags([...contactTags, newTagInput.trim()]);
                          setNewTagInput("");
                        }
                      }}
                      className="rounded border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[11px] text-white/70 hover:bg-white/[0.08]"
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* NOTAS */}
                <div className="mt-4 border-t border-white/[0.06] pt-3">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    NOTES
                  </span>
                  <textarea
                    rows={2}
                    value={contactNotes}
                    onChange={(e) => setContactNotes(e.target.value)}
                    placeholder="Add a note about this customer..."
                    className="mt-1.5 w-full rounded border border-white/[0.08] bg-black/40 p-2 text-xs text-white placeholder:text-white/30 focus:outline-none"
                  />
                </div>
              </div>

              {/* Deal Stage Controls */}
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Pipeline Stage & Deal Intelligence</span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      STAGE_METADATA[activeThread.dealStage].badgeClass
                    }`}
                  >
                    {STAGE_METADATA[activeThread.dealStage].label}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-1.5">
                  {(["lead", "qualified", "proposal", "won", "churned"] as InboxDealStage[]).map(
                    (stg) => {
                      const isCurrent = activeThread.dealStage === stg;
                      return (
                        <button
                          key={stg}
                          type="button"
                          onClick={() => handleStageChange(stg)}
                          className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                            isCurrent
                              ? "bg-blue-600 font-semibold text-white shadow-sm"
                              : "border border-white/[0.05] bg-white/[0.02] text-white/60 hover:bg-white/[0.06] hover:text-white"
                          }`}
                        >
                          <span>{STAGE_METADATA[stg].label}</span>
                          {isCurrent && <CheckCircle2 size={13} />}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              {/* Instant Stripe Billing Generator */}
              <div className="rounded-xl border border-blue-500/20 bg-blue-950/10 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                  <CreditCard size={15} />
                  Instant Stripe Billing
                </div>
                <p className="mt-1 text-[11px] text-white/50">
                  Generate verified checkout session and attach to active conversation.
                </p>

                <div className="mt-3 space-y-2.5">
                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-white/40">
                      Product / Package Name
                    </label>
                    <input
                      type="text"
                      value={stripeProduct}
                      onChange={(e) => setStripeProduct(e.target.value)}
                      className="mt-1 w-full rounded-md border border-white/[0.08] bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] uppercase tracking-wider text-white/40">
                      Invoice Amount ($ USD)
                    </label>
                    <div className="relative mt-1">
                      <DollarSign
                        size={13}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40"
                      />
                      <input
                        type="number"
                        value={stripeAmount}
                        onChange={(e) => setStripeAmount(Number(e.target.value))}
                        className="w-full rounded-md border border-white/[0.08] bg-black/40 py-1.5 pl-7 pr-2.5 text-xs font-semibold text-emerald-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex gap-1.5 pt-1">
                    {[1200, 4800, 18500].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setStripeAmount(preset)}
                        className="rounded border border-white/[0.06] bg-white/[0.02] px-2 py-0.5 text-[10px] text-white/60 hover:bg-white/[0.06]"
                      >
                        ${preset.toLocaleString()}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateStripeLink}
                    disabled={generatingStripe}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <Zap size={13} />
                    {generatingStripe
                      ? "Generating..."
                      : "Create & Insert Stripe Checkout"}
                  </button>
                </div>
              </div>

              {/* VIP Client Group Card */}
              <div className="rounded-xl border border-indigo-500/20 bg-gradient-to-br from-indigo-950/20 to-black/40 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Users size={14} className="text-indigo-400" />
                    VIP Telegram Group Gating
                  </span>
                  <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300">
                    PAID ACCESS
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-white/50">
                  Generate a single-use join link for your private client group and send directly to customer.
                </p>
                <button
                  type="button"
                  onClick={handleSendGroupInvite}
                  disabled={generatingInvite}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Send size={13} />
                  {generatingInvite ? "Dispatching VIP Link..." : "Send Paid Group Invite Link"}
                </button>
              </div>

              {/* Omnichannel SLA & Operations */}
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">SLA & Operational Routing</span>
                  {activeThread.slaStatus === "breached" ? (
                    <span className="rounded border border-rose-500/30 bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                      BREACHED
                    </span>
                  ) : activeThread.slaStatus === "warning" ? (
                    <span className="rounded border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      WARNING
                    </span>
                  ) : (
                    <span className="rounded border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                      HEALTHY
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 text-[11px] text-white/60">
                  <div className="flex justify-between">
                    <span className="text-white/40">FRT Deadline:</span>
                    <span className="font-medium text-white/80">
                      {activeThread.slaMinutesRemaining !== undefined
                        ? `${activeThread.slaMinutesRemaining} mins remaining`
                        : "Active"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/40">Assigned Team:</span>
                    <span className="font-medium text-white/80">
                      {activeThread.assignedTeam || "General Desk"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/40">Collision Lease:</span>
                    <span className="font-medium text-emerald-400">
                      {activeThread.lock?.isLocked
                        ? activeThread.lock.isHeldByMe
                          ? "Lease Held by You"
                          : `Locked (${activeThread.lock.lockedByUserName})`
                        : "Unlocked"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Fast Links to Other Modules */}
              <div className="space-y-1.5 border-t border-white/[0.06] pt-3 text-xs">
                <Link
                  href="/dashboard/crm"
                  className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-white/70 transition hover:bg-white/[0.06] hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <Users size={13} />
                    View in CRM Pipeline
                  </span>
                  <ArrowRight size={13} className="text-white/30" />
                </Link>

                <Link
                  href="/dashboard/revenue"
                  className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2 text-white/70 transition hover:bg-white/[0.06] hover:text-white"
                >
                  <span className="flex items-center gap-2">
                    <DollarSign size={13} />
                    Open Revenue Hub
                  </span>
                  <ArrowRight size={13} className="text-white/30" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-white/30">
              <Users className="w-8 h-8 mb-2 opacity-30 text-zinc-500" />
              <p className="font-medium text-zinc-400">No Contact Selected</p>
              <p className="mt-1 text-[11px] text-zinc-500 max-w-[200px]">
                Customer details, deal stage, and instant billing will appear here when a conversation is open.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
