"use client";

import { useState, type FormEvent } from "react";
import ui from "@/components/dashboard/ui.module.css";
import { BUSINESS_TYPES } from "@/lib/sms/number-request";
import s from "./connections.module.css";

const EMPTY = { legalName: "", businessType: "", website: "", street: "", city: "", state: "", zip: "", firstName: "", lastName: "", jobTitle: "", email: "", cell: "" };

/** What phone carriers ask for before a business can send texts. */
export default function NumberRequest({ onSent, onByHand }: { onSent: () => void; onByHand: () => void }) {
  const [hasEin, setHasEin] = useState<boolean | null>(null);
  const [values, setValues] = useState(EMPTY);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const field = (key: keyof typeof EMPTY) => ({ value: values[key], maxLength: 120, onChange: (event: { target: { value: string } }) => setValues((current) => ({ ...current, [key]: event.target.value })) });

  async function send(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/text-number", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, hasEin, agreed }) });
      const data = await response.json();
      if (!data.success) throw new Error(data.error);
      onSent();
    } catch (reason) {
      setError((reason instanceof Error && reason.message) || "That did not save. Try again.");
      setSaving(false);
    }
  }

  if (hasEin === null) {
    return (
      <>
        <p className={s.text}>Your number is included in your plan. Phone carriers must know who is texting, so we need a few details first.</p>
        <p className={s.text}><b>Does your business have an EIN?</b> It is the tax number the IRS gives a company.</p>
        <div className={s.choices}>
          <button type="button" onClick={() => setHasEin(true)}><strong>Yes, it has an EIN</strong><span>We register your company.</span></button>
          <button type="button" onClick={() => setHasEin(false)}><strong>No EIN</strong><span>We register you as the owner.</span></button>
        </div>
        <div className={ui.sheetFoot}><button type="button" className={ui.plain} onClick={onByHand}>I have the number details</button></div>
      </>
    );
  }

  return (
    <form onSubmit={send}>
      <div className={ui.form}>
        <label className={ui.wide}>{hasEin ? "Company name, exactly as on the IRS letter" : "Business name"}<input required autoComplete="organization" {...field("legalName")} /></label>
        {hasEin && (
          <label>Type of company
            <select required {...field("businessType")}><option value="" disabled>Choose one</option>{BUSINESS_TYPES.map((type) => <option key={type}>{type}</option>)}</select>
          </label>
        )}
        <label className={hasEin ? undefined : ui.wide}>Website, if you have one<input autoComplete="url" inputMode="url" {...field("website")} /></label>
        <label className={ui.wide}>Street address<input required autoComplete="street-address" {...field("street")} /></label>
        <label className={ui.wide}>City<input required autoComplete="address-level2" {...field("city")} /></label>
        <label>State<input required autoComplete="address-level1" placeholder="FL" {...field("state")} maxLength={2} /></label>
        <label>ZIP code<input required autoComplete="postal-code" inputMode="numeric" {...field("zip")} maxLength={10} /></label>
        <label>First name<input required autoComplete="given-name" {...field("firstName")} /></label>
        <label>Last name<input required autoComplete="family-name" {...field("lastName")} /></label>
        {hasEin && <label className={ui.wide}>Your job title<input required autoComplete="organization-title" placeholder="Owner" {...field("jobTitle")} /></label>}
        <label>Business email<input required type="email" autoComplete="email" {...field("email")} /></label>
        <label>Your cell number<input required type="tel" autoComplete="tel" {...field("cell")} /></label>
      </div>
      <p className={ui.note}>{hasEin ? "We ask you for the EIN itself when we register." : "Use your real cell. The carriers text it a code, and it must be answered within 24 hours."} Never write a Social Security number here.</p>
      <label className={s.check}><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />I may sign for this business. J10 may share these details with Twilio and phone carriers to register my number.</label>
      {error && <p role="alert" className={ui.error}>{error}</p>}
      <div className={ui.sheetFoot}>
        <button type="button" className={ui.plain} onClick={() => setHasEin(null)}>Back</button>
        <button type="submit" className="j10-gold-button" disabled={saving || !agreed}>{saving ? "Sending…" : "Send my details"}</button>
      </div>
    </form>
  );
}
