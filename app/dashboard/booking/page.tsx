"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import J10Buddy from "@/components/brand/J10Buddy";
import s from "./booking.module.css";

type Status = "pending" | "scheduled" | "completed" | "canceled" | "rescheduled" | "no_show";
type Booking = {
  id: string;
  title: string;
  scheduled_at: string;
  duration_minutes: number;
  status: Status;
  notes: string | null;
  thread_id: string | null;
  contact?: { name: string | null; phone: string | null } | null;
};

const labels: Record<Status, string> = { pending: "Waiting for you", scheduled: "Scheduled", completed: "Done", canceled: "Canceled", rescheduled: "Moved", no_show: "No-show" };
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function weekStart(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}
/** Adds calendar days, so weeks stay right when the clocks change. */
function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export default function BookingPage() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState("");
  const [week, setWeek] = useState(() => weekStart(new Date()));
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [full, setFull] = useState(false);
  const [canceling, setCanceling] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/crm/bookings", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error();
      setBookings(data.bookings);
      setError("");
    } catch {
      setError("Could not load your bookings. Refresh to try again.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(week, index)), [week]);
  const today = new Date();
  const on = (date: Date) => (bookings ?? []).filter((item) => new Date(item.scheduled_at).toDateString() === date.toDateString());
  const open = (bookings ?? []).filter((item) => item.status === "scheduled");
  const pending = (bookings ?? []).filter((item) => item.status === "pending" && new Date(item.scheduled_at) > today);
  const inWeek = open.filter((item) => days.some((day) => day.toDateString() === new Date(item.scheduled_at).toDateString()));
  const overdue = open.filter((item) => new Date(item.scheduled_at).getTime() + item.duration_minutes * 60_000 < today.getTime());

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const scheduledAt = new Date(`${form.get("date")}T${form.get("time")}`);
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/crm/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.get("title"),
          scheduledAt: scheduledAt.toISOString(),
          durationMinutes: Number(form.get("duration")),
          notes: form.get("notes"),
          force: full,
        }),
      });
      if (response.status === 409) {
        setFull(true);
        return;
      }
      if (!response.ok) throw new Error();
      setFull(false);
      setWeek(weekStart(scheduledAt));
      setAdding(false);
      await load();
    } catch {
      setError("The booking was not saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function mark(id: string, status: Status) {
    setError("");
    setNotice("");
    setBusy(id);
    const response = await fetch("/api/crm/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    }).catch(() => null);
    const data = await response?.json().catch(() => null);
    setBusy(null);
    setCanceling(null);
    if (!response?.ok) setError(data?.error || "That change was not saved. Please try again.");
    else if (data.told === "sent") setNotice("Done. The customer was told in the chat.");
    else if (data.told === "failed") setError("Saved, but J10 could not write to the customer. Call or message them yourself.");
    else if (data.told === "no_chat") setNotice(`${status === "canceled" ? "Canceled" : "Saved"}. J10 cannot reach this customer, so tell them yourself.`);
    await load();
  }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Booking</h1>
          <p>Everything booked by J10 and by you. <Link href="/dashboard/bot-setup?tab=booking">Set your hours and days off</Link></p>
        </div>
        <button type="button" className="j10-gold-button" onClick={() => setAdding(true)}><Plus size={17} /> New booking</button>
      </header>

      {error && <p className={s.error} role="alert">{error}</p>}

      {notice && <p className={s.notice} role="status">{notice}</p>}

      {pending.length > 0 && (
        <section className={s.waiting}>
          <h2>{pending.length === 1 ? "One booking waits for you" : `${pending.length} bookings wait for you`}</h2>
          {pending.map((item) => (
            <div key={item.id}>
              <p><strong>{item.title}</strong><span>{new Date(item.scheduled_at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {item.duration_minutes} min</span>{item.notes && <span>{item.notes}</span>}</p>
              <button type="button" disabled={busy === item.id} onClick={() => void mark(item.id, "canceled")}>Decline</button>
              <button type="button" className="j10-gold-button" disabled={busy === item.id} onClick={() => void mark(item.id, "scheduled")}>{busy === item.id ? "Saving…" : "Confirm"}</button>
            </div>
          ))}
        </section>
      )}

      {adding && (
        <form className={s.form} onSubmit={add} onChange={() => setFull(false)}>
          <div className={s.formHead}><h2>New booking</h2><button type="button" onClick={() => setAdding(false)} aria-label="Close"><X size={18} /></button></div>
          <label className={s.wide}>Service and customer<input name="title" required maxLength={160} autoFocus placeholder="Consultation, Maria" /></label>
          <label>Date<input name="date" type="date" required defaultValue={localDate(today)} /></label>
          <label>Time<input name="time" type="time" required defaultValue="09:00" /></label>
          <label>Length<select name="duration" defaultValue="60"><option value="30">30 minutes</option><option value="60">1 hour</option><option value="120">2 hours</option><option value="240">Half day</option><option value="480">Full day</option></select></label>
          <label className={s.wide}>Notes<textarea name="notes" rows={2} maxLength={1000} placeholder="Address, phone, access details" /></label>
          {full && <p className={`${s.wide} ${s.full}`} role="alert">Another booking already takes this time. Change the time, or book it anyway.</p>}
          <button className="j10-gold-button" disabled={saving}>{saving ? "Saving…" : full ? "Book anyway" : "Save booking"}</button>
        </form>
      )}

      <dl className={s.stats}>
        <div><dt>Today</dt><dd>{bookings ? on(today).filter((item) => item.status === "scheduled").length : "–"}</dd></div>
        <div><dt>This view</dt><dd>{bookings ? inWeek.length : "–"}</dd></div>
        <div><dt>All upcoming</dt><dd>{bookings ? open.length - overdue.length : "–"}</dd></div>
        <div data-warn={overdue.length > 0 || undefined}><dt>Needs an update</dt><dd>{bookings ? overdue.length : "–"}</dd></div>
      </dl>

      <div className={s.bar}>
        <button type="button" onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week"><ChevronLeft size={17} /></button>
        <button type="button" onClick={() => setWeek(weekStart(new Date()))}>This week</button>
        <button type="button" onClick={() => setWeek(addDays(week, 7))} aria-label="Next week"><ChevronRight size={17} /></button>
        <strong>{days[0].toLocaleDateString(undefined, { month: "long", day: "numeric" })} – {days[6].toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}</strong>
      </div>

      {bookings?.length === 0 && !adding ? (
        <div className={s.empty}>
          <J10Buddy mood="ask" size={150} />
          <h2>What&apos;s your next booking?</h2>
          <p>Add it here and it shows up on your schedule and in your command center.</p>
          <button type="button" className="j10-gold-button" onClick={() => setAdding(true)}><Plus size={17} /> Add the first booking</button>
        </div>
      ) : (
        <div className={s.week}>
          {days.map((day) => (
            <section key={day.getTime()} data-today={day.toDateString() === today.toDateString() || undefined}>
              <h2>{day.toLocaleDateString(undefined, { weekday: "short" })} <b>{day.getDate()}</b></h2>
              {on(day).map((item) => (
                <article key={item.id} data-status={item.status}>
                  <time>{time(item.scheduled_at)} · {item.duration_minutes} min</time>
                  <strong>{item.title}</strong>
                  {item.contact?.name && <span>{item.contact.name}</span>}
                  {item.notes && <span>{item.notes}</span>}
                  {item.status === "scheduled" && canceling === item.id ? (
                    <div className={s.sure}>
                      <small>{item.thread_id ? "Cancel it and tell the customer?" : "Cancel this booking?"}</small>
                      <button type="button" onClick={() => setCanceling(null)}>Keep</button>
                      <button type="button" disabled={busy === item.id} onClick={() => void mark(item.id, "canceled")}>Cancel it</button>
                    </div>
                  ) : item.status === "scheduled" ? (
                    <div>
                      {new Date(item.scheduled_at) <= today && (
                        <>
                          <button type="button" disabled={busy === item.id} onClick={() => void mark(item.id, "completed")} aria-label={`Mark ${item.title} done`}>Done</button>
                          <button type="button" disabled={busy === item.id} onClick={() => void mark(item.id, "no_show")} aria-label={`Mark ${item.title} as a no-show`}>No-show</button>
                        </>
                      )}
                      <button type="button" onClick={() => setCanceling(item.id)} aria-label={`Cancel ${item.title}`}>Cancel</button>
                    </div>
                  ) : (
                    <em>{labels[item.status]}</em>
                  )}
                </article>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
