"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import J10Buddy, { type BuddyMood } from "@/components/brand/J10Buddy";
import { answerPublicQuestion } from "@/lib/marketing/public-faq";
import s from "./j10-chat.module.css";

const SEEN = "j10_chat_hello";
const topics = ["Pricing", "Is it for plumbers?", "Missed calls", "72-hour trial"];

/** Public chat. Answers come from fixed text in the browser: nothing typed here is sent or stored. */
export default function J10Chat() {
  const [open, setOpen] = useState(false);
  const [hello, setHello] = useState(false);
  const [mood, setMood] = useState<BuddyMood>("idle");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<{ user: boolean; text: string }[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(undefined);

  useEffect(() => {
    if (window.sessionStorage.getItem(SEEN)) return;
    const show = window.setTimeout(() => {
      setHello(true);
      window.sessionStorage.setItem(SEEN, "1");
    }, 5000);
    const hide = window.setTimeout(() => setHello(false), 15000);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, mood]);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  function ask(value: string) {
    const text = value.trim().slice(0, 500);
    if (!text || mood === "think") return;
    setMessages((list) => [...list.slice(-18), { user: true, text }]);
    setQuestion("");
    setMood("think");
    timer.current = window.setTimeout(() => {
      setMessages((list) => [...list, { user: false, text: answerPublicQuestion(text) }]);
      setMood("wave");
      timer.current = window.setTimeout(() => setMood("idle"), 2200);
    }, 700);
  }

  return (
    <>
      <div className={s.dock} hidden={open}>
        {hello && (
          <p className={s.hello}>
            Hi, I&apos;m J10. Missing calls while you&apos;re on a job?
            <button type="button" onClick={() => setHello(false)} aria-label="Dismiss"><X size={13} /></button>
          </p>
        )}
        <button ref={launcher} type="button" className={s.launcher} aria-expanded={open} aria-controls="j10-faq-chat" onClick={() => { setHello(false); setOpen(true); }}>
          <J10Buddy mood={hello ? "wave" : "idle"} size={74} />
          <span>Ask J10</span>
        </button>
      </div>

      {open && (
        <section id="j10-faq-chat" className={s.chat} role="region" aria-label="Ask J10" onKeyDown={(event) => event.key === "Escape" && close()}>
          <header>
            <J10Buddy mood={mood} size={70} />
            <div><strong>Ask J10</strong><small>{mood === "think" ? "Thinking…" : "Automated FAQ assistant"}</small></div>
            <button type="button" onClick={close} aria-label="Close chat"><X size={20} /></button>
          </header>
          <div className={s.log} ref={log} role="log" aria-live="polite">
            <p>What would you like to know? Please don&apos;t share private information here.</p>
            {messages.map((message, index) => (
              <p key={index} data-user={message.user || undefined}>
                <span className="sr-only">{message.user ? "You" : "J10"}: </span>{message.text}
              </p>
            ))}
            {mood === "think" && <p className={s.typing} aria-hidden="true"><i /><i /><i /></p>}
          </div>
          <div className={s.topics}>{topics.map((topic) => <button type="button" key={topic} onClick={() => ask(topic)}>{topic}</button>)}</div>
          <form onSubmit={(event) => { event.preventDefault(); ask(question); }}>
            <input ref={input} aria-label="Your question" placeholder="Ask a question" maxLength={500} value={question} onChange={(event) => setQuestion(event.target.value)} />
            <button disabled={!question.trim() || mood === "think"} aria-label="Send question"><Send size={18} /></button>
          </form>
          <small className={s.links}><Link href="/pricing">Pricing</Link> · <Link href="/contact">Talk to a person</Link></small>
        </section>
      )}
    </>
  );
}
