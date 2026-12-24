"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, ChevronRight, MessageCircle, Phone, Plus, Search, X } from "lucide-react";

import J10Buddy from "@/components/brand/J10Buddy";
import CountUp from "@/components/dashboard/CountUp";
import ui from "@/components/dashboard/ui.module.css";
import { buildContextualWhatsAppLink, formatUSD, getStalenessInfo, groupContactsByStage } from "@/lib/crm/service";
import type { ContactStatus, ContactType, CRMContact } from "@/types/crm";
import s from "./crm.module.css";

type CRMResponse = { success: boolean; contacts?: CRMContact[]; contact?: CRMContact; error?: string };

const STAGES: ContactStatus[] = ["New", "Contacted", "Qualified", "Interested", "Won", "Lost"];
const TYPES: ContactType[] = ["Lead", "Prospect", "Customer"];
const NEXT_STAGE: Partial<Record<ContactStatus, ContactStatus>> = {
  New: "Contacted",
  Contacted: "Qualified",
  Qualified: "Interested",
  Interested: "Won",
};
const isOpen = (contact: CRMContact) => contact.status !== "Won" && contact.status !== "Lost";
const total = (contacts: CRMContact[]) => contacts.reduce((sum, c) => sum + (Number(c.estimated_value) || 0), 0);

function fullName(contact: CRMContact) {
  return [contact.first_name, contact.last_name].filter(Boolean).join(" ").trim() || "No name";
}

function initials(contact: CRMContact) {
  return `${contact.first_name?.[0] ?? ""}${contact.last_name?.[0] ?? ""}`.toUpperCase() || "?";
}

async function send(url: string, method: string, body?: unknown): Promise<CRMResponse> {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json()) as CRMResponse;
  if (!response.ok || !data.success) throw new Error(data.error || "That did not save. Try again.");
  return data;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "That did not save. Try again.");

export default function CRMPage() {
  const [contacts, setContacts] = useState<CRMContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState<ContactStatus | "All">("All");
  const [view, setView] = useState<"list" | "board">("list");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadCRM = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const data = await fetch("/api/crm", { cache: "no-store" }).then((response) => response.json() as Promise<CRMResponse>);
      if (!data.success || !Array.isArray(data.contacts)) throw new Error("load failed");
      setContacts(data.contacts);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Links from the home page open the list on one stage.
    const wanted = new URLSearchParams(window.location.search).get("status") as ContactStatus | null;
    if (wanted && STAGES.includes(wanted)) setStage(wanted);
    void loadCRM();
  }, [loadCRM]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return contacts.filter(
      (contact) =>
        (view === "board" || stage === "All" || contact.status === stage) &&
        (!query || [fullName(contact), contact.email, contact.company, contact.phone].some((value) => value?.toLowerCase().includes(query))),
    );
  }, [contacts, search, stage, view]);

  function place(contact: CRMContact) {
    setContacts((current) => current.map((item) => (item.id === contact.id ? contact : item)));
  }

  async function update(contact: CRMContact, body: Record<string, unknown>) {
    setSavingId(contact.id);
    setErrorMessage("");
    try {
      const data = await send(`/api/crm/${contact.id}`, "PATCH", body);
      if (data.contact) place(data.contact);
    } catch (error) {
      setErrorMessage(reason(error));
    } finally {
      setSavingId(null);
    }
  }
  const move = (contact: CRMContact, status: ContactStatus) => update(contact, { action: "update", status });

  const open = contacts.filter(isOpen);
  const won = contacts.filter((contact) => contact.status === "Won");
  const selected = contacts.find((contact) => contact.id === openId) ?? null;

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Lead Center</h1>
          <p>Everyone who contacted you, and where each one stands.</p>
        </div>
        <button type="button" className="j10-gold-button" onClick={() => setCreating(true)}><Plus size={17} /> Add customer</button>
      </header>

      <section className={ui.stats} aria-label="Totals">
        <div><span>Open</span><strong><CountUp value={open.length} /></strong></div>
        <div><span>Not contacted yet</span><strong><CountUp value={open.filter((contact) => contact.status === "New").length} /></strong></div>
        <div><span>Open value</span><strong><CountUp value={total(open)} format={formatUSD} /></strong></div>
        <div><span>Won</span><strong><CountUp value={total(won)} format={formatUSD} /></strong></div>
      </section>

      <div className={ui.toolbar}>
        <label className={ui.search}>
          <Search size={16} aria-hidden="true" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, phone, or email" aria-label="Search customers" />
        </label>
        {view === "list" && (
          <select className={ui.select} value={stage} onChange={(event) => setStage(event.target.value as ContactStatus | "All")} aria-label="Stage">
            <option value="All">All stages</option>
            {STAGES.map((item) => <option key={item}>{item}</option>)}
          </select>
        )}
        <div className={`${ui.segment} ${ui.push}`} role="group" aria-label="View">
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>List</button>
          <button type="button" aria-pressed={view === "board"} onClick={() => setView("board")}>Board</button>
        </div>
      </div>

      {errorMessage && <p className={ui.error} role="alert">{errorMessage}</p>}

      {loading ? (
        <div aria-hidden="true">{[0, 1, 2, 3, 4].map((row) => <div key={row} className={ui.skeleton} />)}</div>
      ) : loadFailed ? (
        <div className={`${ui.panel} ${ui.empty}`}>
          <h2>Your customers did not load</h2>
          <p>Nothing is lost. Check your connection and try again.</p>
          <button type="button" className={ui.plain} onClick={() => void loadCRM()}>Try again</button>
        </div>
      ) : contacts.length === 0 ? (
        <div className={`${ui.panel} ${ui.empty}`}>
          <J10Buddy mood="wave" size={104} />
          <h2>No customers yet</h2>
          <p>When someone writes to you, J10 adds them here. You can also add one yourself.</p>
          <button type="button" className={ui.plain} onClick={() => setCreating(true)}>Add customer</button>
        </div>
      ) : view === "board" ? (
        <div className={s.board}>
          {groupContactsByStage(filtered).map((column) => (
            <section key={column.stage} aria-label={column.label}>
              <h2>{column.label}<span>{column.contacts.length}</span></h2>
              {column.contacts.map((contact) => {
                const next = NEXT_STAGE[contact.status];
                return (
                  <article key={contact.id}>
                    <button type="button" className={s.name} onClick={() => setOpenId(contact.id)}>{fullName(contact)}</button>
                    <p>{contact.company || contact.phone || contact.email || "No details yet"}</p>
                    <footer>
                      <span>{Number(contact.estimated_value) > 0 ? formatUSD(contact.estimated_value) : ""}</span>
                      {next && (
                        <button type="button" disabled={savingId === contact.id} onClick={() => void move(contact, next)}>{next} <ArrowRight size={14} aria-hidden="true" /></button>
                      )}
                    </footer>
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className={`${ui.panel} ${ui.empty}`}><h2>No match</h2><p>Try another name or another stage.</p></div>
      ) : (
        <div className={`${ui.panel} ${ui.rows}`}>
          {filtered.map((contact) => {
            const last = getStalenessInfo(contact.last_contacted_at);
            return (
              <div key={contact.id} className={s.row}>
                <button type="button" className={s.person} onClick={() => setOpenId(contact.id)}>
                  <span className={ui.avatar}>{initials(contact)}</span>
                  <span><strong>{fullName(contact)}</strong><small>{contact.phone || contact.email || contact.company || "No contact details"}</small></span>
                </button>
                <span className={s.value}>{Number(contact.estimated_value) > 0 ? formatUSD(contact.estimated_value) : ""}</span>
                <span className={s.last}>
                  <span className={ui.tag} data-tone={last.isStale ? "warn" : "good"}>{last.label}</span>
                </span>
                <select className={ui.select} value={contact.status} disabled={savingId === contact.id} onChange={(event) => void move(contact, event.target.value as ContactStatus)} aria-label={`Stage for ${fullName(contact)}`}>
                  {STAGES.map((item) => <option key={item}>{item}</option>)}
                </select>
                <button type="button" className={`${ui.quietButton} ${s.open}`} onClick={() => setOpenId(contact.id)} aria-label={`Open ${fullName(contact)}`}><ChevronRight size={18} /></button>
              </div>
            );
          })}
        </div>
      )}

      {creating && (
        <Sheet title="Add customer" onClose={() => setCreating(false)}>
          <ContactForm
            submitLabel="Add customer"
            onCancel={() => setCreating(false)}
            onSubmit={async (values) => {
              await send("/api/crm", "POST", values);
              setCreating(false);
              void loadCRM();
            }}
          />
        </Sheet>
      )}

      {selected && (
        <ContactSheet
          key={selected.id}
          contact={selected}
          onClose={() => setOpenId(null)}
          onUpdate={place}
          onDelete={(id) => {
            setContacts((current) => current.filter((contact) => contact.id !== id));
            setOpenId(null);
          }}
        />
      )}
    </div>
  );
}

function Sheet({ title, note, onClose, children }: { title: string; note?: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className={ui.shade} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={ui.sheet} role="dialog" aria-modal="true" aria-label={title}>
        <header className={ui.sheetHead}>
          <div><h2>{title}</h2>{note && <p>{note}</p>}</div>
          <button type="button" className={ui.quietButton} onClick={onClose} aria-label="Close"><X size={19} /></button>
        </header>
        <div className={ui.sheetBody}>{children}</div>
      </section>
    </div>
  );
}

type ContactValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  jobTitle: string;
  type: ContactType;
  status: ContactStatus;
  source: string;
  estimatedValue: number;
  notes: string;
};

function ContactForm({
  contact,
  submitLabel,
  onCancel,
  onSubmit,
}: {
  contact?: CRMContact;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (values: ContactValues) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setSaving(true);
    setError("");
    try {
      await onSubmit({
        firstName: text("firstName"),
        lastName: text("lastName"),
        email: text("email"),
        phone: text("phone"),
        company: text("company"),
        jobTitle: contact?.job_title ?? "",
        type: text("type") as ContactType,
        status: text("status") as ContactStatus,
        source: contact?.source || "Manual",
        estimatedValue: Math.max(0, Number(text("estimatedValue")) || 0),
        notes: text("notes"),
      });
    } catch (reasonOfFailure) {
      setError(reason(reasonOfFailure));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className={ui.form}>
        <label>First name<input name="firstName" required autoComplete="off" defaultValue={contact?.first_name} /></label>
        <label>Last name<input name="lastName" autoComplete="off" defaultValue={contact?.last_name ?? ""} /></label>
        <label>Phone<input name="phone" type="tel" autoComplete="off" defaultValue={contact?.phone ?? ""} /></label>
        <label>Email<input name="email" type="email" autoComplete="off" defaultValue={contact?.email ?? ""} /></label>
        <label>Company<input name="company" autoComplete="off" defaultValue={contact?.company ?? ""} /></label>
        <label>Worth, in dollars<input name="estimatedValue" type="number" min="0" step="any" inputMode="decimal" defaultValue={contact?.estimated_value || ""} placeholder="0" /></label>
        <label>Stage<select name="status" defaultValue={contact?.status ?? "New"}>{STAGES.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Type<select name="type" defaultValue={contact?.type ?? "Lead"}>{TYPES.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className={ui.wide}>Notes<textarea name="notes" rows={3} defaultValue={contact?.notes ?? ""} /></label>
      </div>
      {error && <p className={ui.error} role="alert">{error}</p>}
      <div className={ui.sheetFoot}>
        <button type="button" className={ui.plain} onClick={onCancel}>Cancel</button>
        <button type="submit" className="j10-gold-button" disabled={saving}>{saving ? "Saving…" : submitLabel}</button>
      </div>
    </form>
  );
}

function ContactSheet({
  contact,
  onClose,
  onUpdate,
  onDelete,
}: {
  contact: CRMContact;
  onClose: () => void;
  onUpdate: (contact: CRMContact) => void;
  onDelete: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reasonOfFailure) {
      setError(reason(reasonOfFailure));
    } finally {
      setBusy(false);
    }
  }

  const facts: [string, string | null][] = [
    ["Phone", contact.phone],
    ["Email", contact.email],
    ["Company", contact.company],
    ["Worth", Number(contact.estimated_value) > 0 ? formatUSD(contact.estimated_value) : null],
    ["Came from", contact.source],
    ["Last contact", getStalenessInfo(contact.last_contacted_at).label],
  ];

  return (
    <Sheet title={fullName(contact)} note={`${contact.type} · ${contact.status}`} onClose={onClose}>
      {editing ? (
        <ContactForm
          contact={contact}
          submitLabel="Save"
          onCancel={() => setEditing(false)}
          onSubmit={async (values) => {
            const data = await send(`/api/crm/${contact.id}`, "PATCH", { action: "update", ...values });
            if (data.contact) onUpdate(data.contact);
            setEditing(false);
          }}
        />
      ) : (
        <>
          <div className={s.reach}>
            {contact.phone && <a className={ui.plain} href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}><Phone size={16} /> Call</a>}
            {contact.phone && <a className={ui.plain} href={buildContextualWhatsAppLink(contact)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> WhatsApp</a>}
            <Link className={ui.plain} href="/dashboard/inbox">Open Inbox</Link>
          </div>
          <dl className={ui.facts}>
            {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {contact.notes && <p className={s.notes}>{contact.notes}</p>}
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.sheetFoot}>
            <button
              type="button"
              className={`${ui.danger} ${s.remove}`}
              disabled={busy}
              onClick={() => {
                if (!window.confirm(`Delete ${fullName(contact)}? This cannot be undone.`)) return;
                void run(async () => {
                  await send(`/api/crm/${contact.id}`, "DELETE");
                  onDelete(contact.id);
                });
              }}
            >
              Delete
            </button>
            <button
              type="button"
              className={ui.plain}
              disabled={busy}
              onClick={() => void run(async () => {
                const data = await send(`/api/crm/${contact.id}`, "PATCH", { action: "contacted" });
                if (data.contact) onUpdate(data.contact);
              })}
            >
              Mark as contacted
            </button>
            <button type="button" className="j10-gold-button" onClick={() => setEditing(true)}>Edit</button>
          </div>
        </>
      )}
    </Sheet>
  );
}
