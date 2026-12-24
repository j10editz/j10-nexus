"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, ExternalLink } from "lucide-react";
import J10Buddy from "@/components/brand/J10Buddy";
import { normalizeReviewLink, reviewRequest } from "@/lib/marketing/review-request";
import s from "./reviews.module.css";

const STORE = "j10_review_link";

export default function ReviewsPage() {
  const [link, setLink] = useState("");
  const [name, setName] = useState("");
  const [spanish, setSpanish] = useState(false);
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const valid = useMemo(() => normalizeReviewLink(link), [link]);
  const message = valid ? reviewRequest({ link: valid, name, spanish }) : "";

  useEffect(() => setLink(window.localStorage.getItem(STORE) ?? ""), []);
  useEffect(() => {
    if (!valid) return setQr("");
    window.localStorage.setItem(STORE, valid);
    let current = true;
    void QRCode.toDataURL(valid, { width: 720, margin: 2, errorCorrectionLevel: "M" }).then((image) => current && setQr(image));
    return () => {
      current = false;
    };
  }, [valid]);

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
          <p>Ask every customer the same way, right after the job. Automatic sending and review replies are coming later.</p>
        </div>
        <J10Buddy mood={copied ? "celebrate" : valid ? "wave" : "ask"} size={118} />
      </header>

      <section className={s.card}>
        <h2>Your Google review link</h2>
        <p>In your Google Business Profile, choose <b>Ask for reviews</b> and copy the link. It is saved in this browser only.</p>
        <input type="url" aria-label="Google review link" placeholder="https://g.page/r/…/review" value={link} onChange={(event) => setLink(event.target.value)} />
        {link && !valid && <small role="alert">That doesn&apos;t look like a Google link. It should start with https:// and come from Google.</small>}
        {valid && <a href={valid} target="_blank" rel="noopener noreferrer">Test the link <ExternalLink size={14} /></a>}
      </section>

      <div className={s.grid} data-ready={Boolean(valid) || undefined}>
        <section className={s.card}>
          <h2>Message to send</h2>
          <div className={s.row}>
            <input aria-label="Customer first name" placeholder="Customer first name (optional)" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} />
            <button type="button" aria-pressed={spanish} onClick={() => setSpanish(!spanish)}>{spanish ? "Español" : "English"}</button>
          </div>
          <blockquote>{message || "Add your link above and the message appears here."}</blockquote>
          <button type="button" className="j10-gold-button" disabled={!valid} onClick={() => void copy()}><Copy size={16} /> {copied ? "Copied" : "Copy message"}</button>
        </section>
        <section className={`${s.card} ${s.qr}`}>
          <h2>QR code for your van and invoices</h2>
          {/* eslint-disable-next-line @next/next/no-img-element -- generated in the browser */}
          {qr ? <img src={qr} alt="QR code that opens your Google review page" /> : <div aria-hidden="true" />}
          {qr && <a className="j10-gold-button" href={qr} download="google-review-qr.png"><Download size={16} /> Download</a>}
        </section>
      </div>
    </div>
  );
}
