"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import s from "../chat.module.css";
import { visitorSecret } from "../visitor";

export default function QuoteForm({ id, business, services, privacyUrl }: { id: string; business: string; services: string[]; privacyUrl: string }) {
  /** Someone who already wrote to this business is not asked who they are again. */
  const [known, setKnown] = useState<boolean | null>(null);
  const [state, setState] = useState<"open" | "sending" | "sent">("open");
  const [error, setError] = useState("");
  const secret = useRef("");
  const key = useRef("");

  useEffect(() => {
    secret.current = visitorSecret(id);
    fetch(`/api/chat/${id}`, { cache: "no-store", headers: { "x-j10-visitor": secret.current } })
      .then((response) => response.json())
      .then((data) => setKnown(Boolean(data.messages?.length)))
      .catch(() => setKnown(false));
  }, [id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setState("sending");
    setError("");
    // The same key is used until it goes through, so a second try never makes a second request.
    key.current ||= crypto.randomUUID();
    try {
      const response = await fetch(`/api/chat/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-j10-visitor": secret.current },
        body: JSON.stringify({ ...fields, key: key.current, quote: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setState("sent");
    } catch (failure) {
      setState("open");
      setError(failure instanceof Error && !(failure instanceof TypeError) && !(failure instanceof SyntaxError) && failure.message ? failure.message : "That did not go through. Try again.");
    }
  }

  if (state === "sent") {
    return (
      <main className={s.closed} role="status">
        <h1>Request sent</h1>
        <p>{business} has it and will get back to you.</p>
        <Link className={s.next} href={`/chat/${id}`}>Add something in the chat</Link>
      </main>
    );
  }

  return (
    <main className={s.quote}>
      <h1>Request a quote</h1>
      <p>Tell {business} what you need.</p>
      <form className={s.fields} onSubmit={submit}>
        {!known && (
          <>
            <label>Your name<input name="name" required maxLength={80} autoComplete="name" /></label>
            <label>Phone or email<input name="reach" required maxLength={120} /></label>
          </>
        )}
        {services.length > 0 && (
          <label>Service
            <select name="service" defaultValue="">
              <option value="">Not sure yet</option>
              {services.map((service) => <option key={service}>{service}</option>)}
            </select>
          </label>
        )}
        <label>What do you need?<textarea name="text" required rows={4} maxLength={1000} /></label>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className={s.trap} />
        {error && <p className={s.error} role="alert">{error}</p>}
        <button type="submit" disabled={known === null || state === "sending"}>{state === "sending" ? "Sending…" : "Send request"}</button>
        <p className={s.small}>We use your details to reply to you. <a href={privacyUrl} target="_blank" rel="noreferrer">Privacy</a></p>
      </form>
    </main>
  );
}
