"use client";

import { Plus, X } from "lucide-react";

import ui from "@/components/dashboard/ui.module.css";
import { serviceMinutes, stripeLink, type BookingSettings, type OpenRange } from "@/lib/booking/settings";
import s from "./receptionist.module.css";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 480];
const NOTICE = [[0, "None"], [60, "1 hour"], [120, "2 hours"], [240, "4 hours"], [1440, "1 day"], [2880, "2 days"]] as const;

const say = (minutes: number) => (minutes < 60 ? `${minutes} minutes` : minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`);
const toInput = (minutes: number) => `${String(Math.floor(Math.min(minutes, 1439) / 60)).padStart(2, "0")}:${String(Math.min(minutes, 1439) % 60).padStart(2, "0")}`;
/** 11:59 PM means "until midnight". */
const fromInput = (text: string) => {
  const [hour, minute] = text.split(":").map(Number);
  const total = hour * 60 + minute;
  return total === 1439 ? 1440 : total;
};
export const BAD_DEPOSIT_LINK = "This is not a live Stripe payment link. It starts with https://buy.stripe.com/ and has no \"test\" in it.";
const options = (list: number[], current: number) => [...new Set([...list, current])].sort((a, b) => a - b);

export function Switch({ on, label, hint, onChange }: { on: boolean; label: string; hint: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`${ui.wide} ${s.switch}`} onClick={() => onChange(!on)}>
      <span><strong>{label}</strong><small>{hint}</small></span>
      <i />
    </button>
  );
}

export default function BookingRules({ rules, services, onChange }: { rules: BookingSettings; services: { name: string; duration?: string }[]; onChange: (rules: BookingSettings) => void }) {
  const set = (values: Partial<BookingSettings>) => onChange({ ...rules, ...values });
  const setDay = (day: number, ranges: OpenRange[]) => set({ hours: rules.hours.map((current, index) => (index === day ? ranges : current)) });
  const noLength = services.filter((service) => service.name.trim() && serviceMinutes(service.duration, 0) === 0).map((service) => service.name);

  return (
    <>
      <Switch on={rules.enabled} label="Take bookings" hint="J10 offers your free times in the chat and saves the booking." onChange={(enabled) => set({ enabled })} />
      {rules.enabled && (
        <>
          <Switch on={rules.approveFirst} label="Ask me before confirming" hint="The time is held. The customer hears yes or no from you first." onChange={(approveFirst) => set({ approveFirst })} />
          <Switch on={rules.reminders} label="Send reminders" hint="A day before and two hours before. On WhatsApp, only if the customer wrote in the last 24 hours." onChange={(reminders) => set({ reminders })} />

          <div className={`${ui.wide} ${s.hours}`}>
            <h3>When customers can book</h3>
            {[1, 2, 3, 4, 5, 6, 0].map((day) => {
              const ranges = rules.hours[day];
              return (
                <div key={day}>
                  <label><input type="checkbox" checked={ranges.length > 0} onChange={(event) => setDay(day, event.target.checked ? [[540, 1020]] : [])} />{DAYS[day]}</label>
                  <div>
                    {ranges.length === 0 && <span>Closed</span>}
                    {ranges.map(([start, end], index) => {
                      const change = (range: OpenRange) => setDay(day, ranges.map((current, i) => (i === index ? range : current)));
                      return (
                        <p key={index} data-bad={start >= end || undefined}>
                          <input type="time" aria-label={`${DAYS[day]} opens`} value={toInput(start)} onChange={(event) => event.target.value && change([fromInput(event.target.value), end])} />
                          to
                          <input type="time" aria-label={`${DAYS[day]} closes`} value={toInput(end)} onChange={(event) => event.target.value && change([start, fromInput(event.target.value)])} />
                          {ranges.length > 1 && <button type="button" className={ui.quietButton} aria-label="Remove these hours" onClick={() => setDay(day, ranges.filter((_, i) => i !== index))}><X size={16} /></button>}
                        </p>
                      );
                    })}
                    {ranges.length === 1 && ranges[0][1] - ranges[0][0] > 120 && (
                      <button type="button" className={s.pause} onClick={() => {
                        const [start, end] = ranges[0];
                        const middle = start < 720 && end > 780 ? 720 : Math.round((start + end) / 120) * 60;
                        setDay(day, [[start, middle], [middle + 60, end]]);
                      }}><Plus size={14} /> Break</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <label className={ui.wide}>
            Days off
            <input type="date" onChange={(event) => {
              const day = event.target.value;
              // A half-typed year is not a date yet.
              if (day < "2025" || day > "2100" || rules.daysOff.includes(day)) return;
              set({ daysOff: [...rules.daysOff, day].sort() });
              event.target.value = "";
            }} />
            <small>Holidays and vacations. Choose a date to add it. J10 offers no times on these days.</small>
          </label>
          {rules.daysOff.length > 0 && (
            <div className={`${ui.wide} ${s.off}`}>
              {rules.daysOff.map((day) => (
                <button key={day} type="button" aria-label={`Remove ${day}`} onClick={() => set({ daysOff: rules.daysOff.filter((item) => item !== day) })}>
                  {new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} <X size={14} />
                </button>
              ))}
            </div>
          )}

          <label>
            Usual length
            <select value={rules.length} onChange={(event) => set({ length: Number(event.target.value) })}>{options(LENGTHS, rules.length).map((minutes) => <option key={minutes} value={minutes}>{say(minutes)}</option>)}</select>
            {noLength.length > 0 && <small>Used for {noLength.slice(0, 3).join(", ")}{noLength.length > 3 ? " and others" : ""}. Set another length in Services.</small>}
          </label>
          <label>
            Customers at the same time
            <input type="number" min={1} max={100} value={rules.capacity} onChange={(event) => set({ capacity: Math.max(1, Math.min(100, Math.round(Number(event.target.value)) || 1)) })} />
            <small>How many you can serve at once: chairs, crews or tables.</small>
          </label>
          <label>
            Shortest notice
            <select value={rules.noticeMinutes} onChange={(event) => set({ noticeMinutes: Number(event.target.value) })}>{!NOTICE.some(([minutes]) => minutes === rules.noticeMinutes) && <option value={rules.noticeMinutes}>{say(rules.noticeMinutes)}</option>}{NOTICE.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}</select>
          </label>
          <label className={ui.wide}>
            Deposit link (optional)
            <input type="url" value={rules.depositLink} placeholder="https://buy.stripe.com/..." onChange={(event) => set({ depositLink: event.target.value })} />
            {rules.depositLink.trim() && !stripeLink(rules.depositLink)
              ? <small role="alert">{BAD_DEPOSIT_LINK}</small>
              : <small>In your own Stripe account, open Payment Links, create one for your deposit and paste it here. Turn off &quot;Managed Payments&quot; there, or Stripe takes an extra fee. J10 sends it when a booking is confirmed. The money goes straight to you. Check in Stripe who paid.</small>}
          </label>
        </>
      )}
    </>
  );
}
