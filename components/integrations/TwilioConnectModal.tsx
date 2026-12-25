"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import s from "@/app/dashboard/connections/connections.module.css";

const FIELDS = [
  { key: "accountSid", label: "Account SID", placeholder: "AC…", type: "text" },
  { key: "authToken", label: "Auth Token", placeholder: "", type: "password" },
  { key: "phoneNumber", label: "Phone number", placeholder: "+15551234567", type: "tel" },
] as const;

export default function TwilioConnectModal({ onClose, onConnected }: { onClose: () => void; onConnected: () => void }) {
  const [values, setValues] = useState({ accountSid: "", authToken: "", phoneNumber: "" });
  const [saving, setSaving] = useState(false);
  const [byHand, setByHand] = useState(false);
  const [error, setError] = useState("");
  const [urls, setUrls] = useState<{ sms: string; voice: string } | null>(null);

  async function connect(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/integrations/twilio/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!data.success) throw new Error(data.error);
      setUrls({ sms: data.webhookUrl, voice: data.voiceWebhookUrl });
      onConnected();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Twilio could not be connected.");
    } finally {
      setValues((current) => ({ ...current, authToken: "" }));
      setSaving(false);
    }
  }

  if (urls) {
    return (
      <Sheet title="Number connected" note="Two links to paste in Twilio, then you are done." onClose={onClose}>
        <ol className={s.steps}>
          <li>Open your number in Twilio. Under <b>A message comes in</b>, paste:<code className={s.code}>{urls.sms}</code></li>
          <li>Under <b>A call comes in</b>, paste:<code className={s.code}>{urls.voice}</code></li>
          <li>Ask your phone company to forward <b>unanswered calls only</b> to {values.phoneNumber}. Every call that reaches this number counts as missed.</li>
        </ol>
        <p className={s.text}>US numbers must be registered with Twilio before texts are delivered.</p>
        <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" onClick={onClose}>Done</button></div>
      </Sheet>
    );
  }

  if (!byHand) {
    return (
      <Sheet title="Text messages" note="Your number is included in your plan." onClose={onClose}>
        <p className={s.text}>We set up your text number for you. There is no other account to open and nothing else to pay.</p>
        <p className={s.text}>Phone carriers must approve the number before texts work. That can take days or weeks. Everything else in J10 works meanwhile.</p>
        <div className={ui.sheetFoot}>
          <button type="button" className={ui.plain} onClick={() => setByHand(true)}>I have the number details</button>
          <Link href="/contact?topic=support" className="j10-gold-button">Ask for my number</Link>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Text messages" note="You find these three in the Twilio account." onClose={onClose}>
      <form onSubmit={connect}>
        {FIELDS.map((field) => (
          <label key={field.key} className={`${ui.field} ${s.field}`}>
            {field.label}
            <input
              required
              autoComplete="off"
              type={field.type}
              placeholder={field.placeholder}
              value={values[field.key]}
              onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
            />
          </label>
        ))}
        {error && <p role="alert" className={ui.error}>{error}</p>}
        <div className={ui.sheetFoot}>
          <button type="button" className={ui.plain} onClick={onClose}>Cancel</button>
          <button type="submit" disabled={saving} className="j10-gold-button">{saving ? "Checking with Twilio…" : "Connect"}</button>
        </div>
      </form>
    </Sheet>
  );
}
