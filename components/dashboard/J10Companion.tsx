"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import J10Buddy, { type BuddyMood } from "@/components/brand/J10Buddy";
import { describeTask } from "@/lib/assistant/activity";
import type { AssistantReply } from "@/lib/assistant/answer";
import s from "./j10-companion.module.css";

export const OPEN_ASSISTANT = "j10:open-assistant";
const ASKED = "j10_asked";
const topics = ["What's next?", "Unread messages", "Upcoming jobs", "New leads"];

type Show = { mood: BuddyMood; label: string };
type Message = { user?: boolean } & AssistantReply;

/** J10 in the dashboard: runs while a task is really in progress, asks what is missing, and answers questions. */
export default function J10Companion() {
  const pathname = usePathname();
  const [show, setShow] = useState<Show | null>(null);
  const [nudge, setNudge] = useState<AssistantReply | null>(null);
  const [open, setOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);

  // Watches the page's own requests. It never reads or changes them.
  useEffect(() => {
    const original = window.fetch;
    let active = 0;
    let hide = 0;

    const watched: typeof window.fetch = (resource, init) => {
      const request = original(resource, init);
      const url = resource instanceof Request ? resource.url : String(resource);
      const task = describeTask(url, init?.method ?? (resource instanceof Request ? resource.method : "GET"), window.location.origin);
      if (!task) return request;

      active += 1;
      // Quick saves finish before he would even start running.
      let shown = false;
      const start = window.setTimeout(() => {
        shown = true;
        window.clearTimeout(hide);
        setShow(task);
      }, 300);
      const finish = (ok: boolean) => {
        window.clearTimeout(start);
        active -= 1;
        if (!shown || active > 0) return;
        setShow(ok ? { mood: "celebrate", label: "Done" } : { mood: "oops", label: "That didn't go through" });
        hide = window.setTimeout(() => setShow(null), ok ? 1700 : 3200);
      };
      request.then((response) => finish(response.ok), () => finish(false));
      return request;
    };

    window.fetch = watched;
    return () => {
      window.clearTimeout(hide);
      if (window.fetch === watched) window.fetch = original;
    };
  }, []);

  // One question per visit, and never while a panel is open.
  useEffect(() => {
    // The home page already lists what needs the owner.
    if (window.sessionStorage.getItem(ASKED) || pathname === "/dashboard") return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/assistant", { signal: controller.signal });
        const data = await response.json();
        if (!data.question) return;
        setNudge(data.question);
        window.sessionStorage.setItem(ASKED, "1");
      } catch {
        // Without an answer he simply doesn't ask.
      }
    }, 2500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [pathname]);

  useEffect(() => {
    const listener = () => {
      setNudge(null);
      setOpen(true);
    };
    window.addEventListener(OPEN_ASSISTANT, listener);
    return () => window.removeEventListener(OPEN_ASSISTANT, listener);
  }, []);

  useEffect(() => setNudge(null), [pathname]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, thinking]);

  async function ask(value: string) {
    const text = value.trim();
    if (!text || thinking) return;
    setMessages((list) => [...list.slice(-18), { user: true, text }]);
    setQuestion("");
    setThinking(true);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      const data = await response.json();
      setMessages((list) => [...list, data.reply ?? { text: data.error ?? "I could not answer that just now." }]);
    } catch {
      setMessages((list) => [...list, { text: "I can't reach the server. Check your internet connection and try again." }]);
    } finally {
      setThinking(false);
    }
  }

  function close() {
    setOpen(false);
    // The button is only back on the page after this render.
    window.setTimeout(() => (launcher.current ?? document.querySelector<HTMLElement>("[data-ask-j10]"))?.focus());
  }

  const moving = show?.mood === "run";
  // These pages use this corner, or already show him.
  const cornerInUse = /^\/dashboard(\/inbox|\/bot-setup|$)/.test(pathname);

  return (
    <>
      {show && (
        <div className={s.task} data-moving={moving || undefined} role="status">
          <div className={s.runner}>
            <J10Buddy mood={show.mood} size={118} />
            <span>{show.label}</span>
          </div>
        </div>
      )}

      {!open && !cornerInUse && (
        <div className={s.dock} data-away={show ? true : undefined}>
          {nudge && (
            <div className={s.nudge}>
              <p>{nudge.text}</p>
              <div>
                {nudge.link && <Link href={nudge.link.href} onClick={() => setNudge(null)}>{nudge.link.label}</Link>}
                <button type="button" onClick={() => setNudge(null)}>Later</button>
              </div>
            </div>
          )}
          <button ref={launcher} type="button" className={s.launcher} onClick={() => { setNudge(null); setOpen(true); }} aria-label="Ask J10">
            <J10Buddy mood={nudge ? "ask" : "idle"} size={66} />
          </button>
        </div>
      )}

      {open && (
        <section className={s.panel} role="dialog" aria-label="Ask J10" onKeyDown={(event) => event.key === "Escape" && close()}>
          <header>
            <J10Buddy mood={thinking ? "think" : messages.length ? "idle" : "wave"} size={76} />
            <div><strong>Ask J10</strong><small>{thinking ? "Thinking…" : "Answers from your own workspace"}</small></div>
            <button type="button" onClick={close} aria-label="Close"><X size={19} /></button>
          </header>
          <div className={s.log} ref={log} role="log" aria-live="polite">
            <div className={s.message}>What do you need?</div>
            {messages.map((message, index) => (
              <div key={index} className={s.message} data-user={message.user || undefined}>
                {message.text}
                {message.link && <Link href={message.link.href} onClick={() => setOpen(false)}>{message.link.label}</Link>}
              </div>
            ))}
            {thinking && <div className={s.typing} aria-hidden="true"><i /><i /><i /></div>}
          </div>
          <div className={s.topics}>{topics.map((topic) => <button key={topic} type="button" onClick={() => void ask(topic)}>{topic}</button>)}</div>
          <form onSubmit={(event) => { event.preventDefault(); void ask(question); }}>
            <input ref={input} aria-label="Your question" placeholder="Ask about your business" maxLength={500} value={question} onChange={(event) => setQuestion(event.target.value)} />
            <button disabled={!question.trim() || thinking} aria-label="Send question"><Send size={17} /></button>
          </form>
        </section>
      )}
    </>
  );
}
