"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, ExternalLink } from "lucide-react";
import J10Buddy from "@/components/brand/J10Buddy";
import { Switch } from "@/app/dashboard/bot-setup/BookingRules";
import type { FollowUpSettings } from "@/lib/follow-ups/settings";
import { normalizeReviewLink, reviewRequest } from "@/lib/marketing/review-request";
import s from "./reviews.module.css";

/** Links used to be kept in the browser only. An old one is offered once, then saved with the business. */
const OLD_STORE = "j10_review_link";

export default function ReviewsPage() {
  const [settings, setSettings] = useState<FollowUpSettings | null>(null);
  const [asked, setAsked] = useState(0);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [spanish, setSpanish] = useState(false);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const valid = useMemo(() => normalizeReviewLink(link), [link]);
  const message = valid ? reviewRequest({ link: valid, name, spanish }) : "";
  const savedLink = settings?.reviewLink ?? "";

  const load = useCallback(async () => {
    setProblem("");
    try {
      const response = await fetch("/api/follow-ups", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error();
      setSettings(data.settings);
      setAsked(data.reviewsAsked);
      setLink((typed) => typed || data.settings.reviewLink || window.localStorage.getItem(OLD_STORE) || "");
    } catch {
      setProblem("Your review settings did not load. Refresh the page to try again.");
    }
  }, []);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (!valid) return setQr("");
    let current = true;
    void QRCode.toDataURL(valid, { width: 720, margin: 2, errorCorrectionLevel: "M" }).then((image) => current && setQr(image));
    return () => {
      current = false;
    };
  }, [valid]);

  async function save(change: Partial<FollowUpSettings>) {
    setSaving(true);
    setProblem("");
    try {
      const response = await fetch("/api/follow-ups", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error);
      setSettings(data.settings);
      if (change.reviewLink) window.localStorage.removeItem(OLD_STORE);
    } catch (error) {
      setProblem((error instanceof Error && error.message) || "That did not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  }

  return (
    <div className={s.page}>
      <header>
        <div>
          <h1>Get more reviews</h1>
          <p>Mark a booking done and J10 asks that customer for a review. Everybody gets the same message, once.</p>
        </div>
        <J10Buddy mood={copied ? "celebrate" : valid ? "wave" : "ask"} size={118} />
      </header>

      <section className={s.card}>
        <h2>Your Google review link</h2>
        <p>In your Google Business Profile, choose <b>Ask for reviews</b> and copy the link.</p>
        <form className={s.link} onSubmit={(event) => { event.preventDefault(); if (valid) void save({ reviewLink: valid }); }}>
          <input type="url" aria-label="Google review link" placeholder="https://g.page/r/…/review" value={link} onChange={(event) => setLink(event.target.value)} />
          <button type="submit" className="j10-gold-button" disabled={!settings || !valid || saving || valid === savedLink}>{valid && valid === savedLink ? "Saved" : "Save"}</button>
        </form>
        {link && !valid && <small role="alert">That doesn&apos;t look like a Google link. It should start with https:// and come from Google.</small>}
        {problem && <small role="alert">{problem}</small>}
        {valid && <a href={valid} target="_blank" rel="noopener noreferrer">Test the link <ExternalLink size={14} /></a>}
        {savedLink && settings && (
          <div className={s.auto}>
            <Switch
              on={settings.reviews}
              label="Ask automatically"
              hint={`About an hour after you mark a booking done, between 10 AM and 7 PM. On WhatsApp, only if the customer wrote in the last 24 hours.${asked ? ` Asked so far: ${asked}.` : ""}`}
              onChange={(reviews) => !saving && void save({ reviews })}
            />
          </div>
        )}
      </section>

      <div className={s.grid} data-ready={Boolean(valid) || undefined}>
        <section className={s.card}>
          <h2>Send it yourself</h2>
          <div className={s.row}>
            <input aria-label="Customer first name" placeholder="Customer first name (optional)" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} />
            <button type="button" aria-pressed={spanish} onClick={() => setSpanish(!spanish)}>{spanish ? "Español" : "English"}</button>
          </div>
          <blockquote>{message || "Add your link above and the message appears here."}</blockquote>
          <button type="button" className="j10-gold-button" disabled={!valid} onClick={() => void copy()}><Copy size={16} /> {copied ? "Copied" : "Copy message"}</button>
        </section>
        <section className={`${s.card} ${s.qr}`}>
          <h2>QR code to print or share</h2>
          {/* eslint-disable-next-line @next/next/no-img-element -- generated in the browser */}
          {qr ? <img src={qr} alt="QR code that opens your Google review page" /> : <div aria-hidden="true" />}
          {qr && <a className="j10-gold-button" href={qr} download="google-review-qr.png"><Download size={16} /> Download</a>}
        </section>
      </div>
    </div>
  );
}
