"use client";

import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, X } from "lucide-react";
import type { ChatLine } from "@/lib/web-chat/service";
import s from "./chat.module.css";

const POLL = 4000;

/** A long random secret that lives only in this browser. It is what lets a visitor see their own chat again. */
function visitorSecret(id: string) {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    const key = `j10-chat-${id}`;
    const saved = localStorage.getItem(key);
    if (saved && /^[a-f0-9]{64}$/.test(saved)) return saved;
    const made = make();
    localStorage.setItem(key, made);
    return made;
  } catch {
    // Some browsers block storage inside another site. The chat then lasts until the page is closed.
    return make();
  }
}

export default function ChatWindow({ id, business, privacyUrl }: { id: string; business: string; privacyUrl: string }) {
  const [lines, setLines] = useState<ChatLine[] | null>(null);
  const [waiting, setWaiting] = useState<ChatLine | null>(null);
  const [unsent, setUnsent] = useState<ChatLine | null>(null);
  const [text, setText] = useState("");
  const [person, setPerson] = useState({ name: "", reach: "" });
  const [error, setError] = useState("");
  const [framed, setFramed] = useState(false);
  const secret = useRef("");
  const website = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const started = Boolean(lines?.length);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/chat/${id}`, { cache: "no-store", headers: { "x-j10-visitor": secret.current } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setLines((old) => (old && old.length === data.messages.length && old.at(-1)?.id === data.messages.at(-1)?.id ? old : data.messages));
  }, [id]);

  useEffect(() => {
    secret.current = visitorSecret(id);
    void refresh().catch(() => setLines([])).finally(() => setFramed(window.parent !== window));
  }, [id, refresh]);

  // New replies are only looked for while the chat is on the screen. A closed chat window has no height.
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && window.innerHeight > 0) refresh().catch(() => undefined);
    }, POLL);
    return () => clearInterval(timer);
  }, [started, refresh]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines, waiting, unsent, error]);

  async function send(line: ChatLine) {
    setWaiting(line);
    setUnsent(null);
    setError("");
    try {
      const response = await fetch(`/api/chat/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-j10-visitor": secret.current },
        body: JSON.stringify({ key: line.id, text: line.text, ...person, website: website.current?.value }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setLines(data.messages);
    } catch (failure) {
      setUnsent(line);
      setError(failure instanceof Error && !(failure instanceof TypeError) && !(failure instanceof SyntaxError) && failure.message ? failure.message : "That did not go through. Try again.");
    } finally {
      setWaiting(null);
    }
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!text.trim() || waiting) return;
    void send({ id: crypto.randomUUID(), from: "visitor", text: text.trim(), at: new Date().toISOString() });
    setText("");
  }

  function onKey(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    (event.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
  }

  const extra = waiting ?? unsent;
  const shown = [...(lines ?? []), ...(extra && !lines?.some((line) => line.id === extra.id) ? [extra] : [])];

  return (
    <main className={s.chat}>
      <header className={s.head}>
        <div><h1>{business}</h1><p>Automated assistant. Ask for a person any time.</p></div>
        {framed && <button type="button" aria-label="Close chat" onClick={() => window.parent.postMessage("j10-chat-close", "*")}><X size={20} /></button>}
      </header>

      <div className={s.lines} role="log" aria-live="polite">
        <p className={s.line} data-from="business">Hi! How can we help?</p>
        {shown.map((line) => <p key={line.id} className={s.line} data-from={line.from} data-unsent={line === unsent || undefined}>{line.text}</p>)}
        {waiting && <p className={`${s.line} ${s.typing}`} data-from="business" aria-label="Writing a reply"><i /><i /><i /></p>}
        {error && <p className={s.error} role="alert">{error}{unsent && <button type="button" onClick={() => void send(unsent)}>Send again</button>}</p>}
        <div ref={end} />
      </div>

      <form className={s.form} onSubmit={submit}>
        {lines && !started && (
          <div className={s.person}>
            <input required maxLength={80} placeholder="Your name" aria-label="Your name" autoComplete="name" value={person.name} onChange={(event) => setPerson({ ...person, name: event.target.value })} />
            <input required maxLength={120} placeholder="Phone or email" aria-label="Phone or email" value={person.reach} onChange={(event) => setPerson({ ...person, reach: event.target.value })} />
          </div>
        )}
        <input ref={website} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className={s.trap} />
        <div className={s.write}>
          <textarea rows={1} maxLength={1000} placeholder="Write a message" aria-label="Message" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={onKey} />
          <button type="submit" aria-label="Send" disabled={!lines || !text.trim() || Boolean(waiting)}><ArrowUp size={20} /></button>
        </div>
        <p className={s.small}>{!started && "We use your details to reply to you. "}<a href={privacyUrl} target="_blank" rel="noreferrer">Privacy</a></p>
      </form>
    </main>
  );
}
