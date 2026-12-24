"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowUp, Plus, X } from "lucide-react";

import J10Buddy from "@/components/brand/J10Buddy";
import J10Face from "@/components/brand/J10Face";
import ui from "@/components/dashboard/ui.module.css";
import { KNOWLEDGE_CATEGORIES } from "@/lib/knowledge/service";
import type { KnowledgeCategory, KnowledgeDocument } from "@/types/knowledge";
import s from "./knowledge.module.css";

const CATEGORIES = Object.keys(KNOWLEDGE_CATEGORIES) as KnowledgeCategory[];

/** Ideas only: the hint is never saved, so nobody publishes someone else's facts by accident. */
const STARTERS: { title: string; category: KnowledgeCategory; hint: string }[] = [
  { title: "What we do", category: "product_service", hint: "List each service, what is included, and who it is for." },
  { title: "Our prices", category: "pricing_terms", hint: "Write each price the way you would say it to a customer." },
  { title: "Cancellations and refunds", category: "policies_compliance", hint: "How late can someone cancel? Do they pay anything?" },
  { title: "Location and parking", category: "faq_support", hint: "Your address, the area you serve, and where to park." },
];

async function call(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || "That did not save. Try again.");
  return data;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "That did not save. Try again.");

type Editing = { doc?: KnowledgeDocument; title: string; category: KnowledgeCategory; hint?: string };

export default function KnowledgePage() {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState("");
  const [category, setCategory] = useState<KnowledgeCategory | "all">("all");
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(async () => {
    try {
      setDocuments((await call("/api/knowledge", "GET")).documents ?? []);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => documents.filter((doc) => category === "all" || doc.category === category), [documents, category]);
  const missing = STARTERS.filter((starter) => !documents.some((doc) => doc.category === starter.category));

  async function toggle(doc: KnowledgeDocument) {
    const use = !doc.is_grounding_active;
    const set = (value: boolean) => setDocuments((list) => list.map((item) => (item.id === doc.id ? { ...item, is_grounding_active: value } : item)));
    set(use);
    setError("");
    try {
      await call(`/api/knowledge/${doc.id}`, "PATCH", { is_grounding_active: use });
    } catch (reasonOfFailure) {
      set(!use);
      setError(reason(reasonOfFailure));
    }
  }

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Knowledge</h1>
          <p>The facts J10 uses to answer your customers.</p>
        </div>
        <button type="button" className="j10-gold-button" onClick={() => setEditing({ title: "", category: "product_service" })}><Plus size={17} /> Add a fact</button>
      </header>

      {error && <p className={ui.error} role="alert">{error}</p>}

      <div className={s.columns}>
        <div>
          {loading ? (
            <div aria-hidden="true">{[0, 1, 2].map((row) => <div key={row} className={ui.skeleton} />)}</div>
          ) : loadFailed ? (
            <div className={`${ui.panel} ${ui.empty}`}>
              <h2>Your facts did not load</h2>
              <p>Nothing is lost. Check your connection and try again.</p>
              <button type="button" className={ui.plain} onClick={() => void load()}>Try again</button>
            </div>
          ) : (
            <>
              {documents.length > 3 && (
                <select className={`${ui.select} ${s.filter}`} value={category} onChange={(event) => setCategory(event.target.value as KnowledgeCategory | "all")} aria-label="Show">
                  <option value="all">Everything</option>
                  {CATEGORIES.map((item) => <option key={item} value={item}>{KNOWLEDGE_CATEGORIES[item]}</option>)}
                </select>
              )}
              {shown.length > 0 && (
                <div className={`${ui.panel} ${ui.rows}`}>
                  {shown.map((doc) => (
                    <div key={doc.id} className={s.row} data-off={!doc.is_grounding_active || undefined}>
                      <button type="button" onClick={() => setEditing({ doc, title: doc.title, category: doc.category })}>
                        <strong>{doc.title}</strong>
                        <span>{doc.content}</span>
                        <small>{KNOWLEDGE_CATEGORIES[doc.category]}</small>
                      </button>
                      <button type="button" role="switch" aria-checked={doc.is_grounding_active} aria-label={`J10 may use “${doc.title}”`} className={s.switch} onClick={() => void toggle(doc)}><i /></button>
                    </div>
                  ))}
                </div>
              )}
              {missing.length > 0 && category === "all" && (
                <section className={s.starters}>
                  <h2>{documents.length ? "Customers also ask about" : "Start with one of these"}</h2>
                  <div>
                    {missing.map((starter) => (
                      <button key={starter.title} type="button" onClick={() => setEditing({ title: starter.title, category: starter.category, hint: starter.hint })}>
                        <strong>{starter.title}</strong>
                        <span>{starter.hint}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <AskJ10 />
      </div>

      {editing && <Editor editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}
    </div>
  );
}

function AskJ10() {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [answer, setAnswer] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function ask(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setAsked(text);
    setAnswer("");
    setQuestion("");
    try {
      setAnswer((await call("/api/knowledge/test", "POST", { question: text })).result.answer);
      setFailed(false);
    } catch (reasonOfFailure) {
      setAnswer(reason(reasonOfFailure));
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className={`${ui.panel} ${s.ask}`}>
      <J10Buddy mood={busy ? "think" : "idle"} size={92} />
      <h2>Try it</h2>
      <p>Ask what a customer would ask.</p>
      <div className={s.talk} aria-live="polite">
        {asked && <p className={s.asked}>{asked}</p>}
        {busy && <p className={s.wait}><i /><i /><i /></p>}
        {answer && <p className={s.answer} data-bad={failed || undefined}><J10Face size={20} />{answer}</p>}
      </div>
      <form onSubmit={ask}>
        <input value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={300} placeholder="How much is it?" aria-label="Question" />
        <button type="submit" disabled={busy || !question.trim()} aria-label="Ask"><ArrowUp size={18} strokeWidth={2.4} /></button>
      </form>
    </aside>
  );
}

function Editor({ editing, onClose, onSaved }: { editing: Editing; onClose: () => void; onSaved: () => void }) {
  const { doc } = editing;
  const [title, setTitle] = useState(editing.title);
  const [category, setCategory] = useState(editing.category);
  const [content, setContent] = useState(doc?.content ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      onSaved();
    } catch (reasonOfFailure) {
      setError(reason(reasonOfFailure));
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const values = { title: title.trim(), category, content: content.trim() };
    void run(() =>
      doc
        ? call(`/api/knowledge/${doc.id}`, "PATCH", values)
        : call("/api/knowledge", "POST", { ...values, tags: [], is_grounding_active: true }),
    );
  }

  return (
    <div className={ui.shade}>
      <section className={ui.sheet} role="dialog" aria-modal="true" aria-label={doc ? "Edit fact" : "Add a fact"}>
        <header className={ui.sheetHead}>
          <div><h2>{doc ? "Edit" : "Add a fact"}</h2></div>
          <button type="button" className={ui.quietButton} onClick={onClose} aria-label="Close"><X size={19} /></button>
        </header>
        <form className={ui.sheetBody} onSubmit={save}>
          <div className={ui.form}>
            <label>Title<input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Our prices" /></label>
            <label>About<select value={category} onChange={(event) => setCategory(event.target.value as KnowledgeCategory)}>{CATEGORIES.map((item) => <option key={item} value={item}>{KNOWLEDGE_CATEGORIES[item]}</option>)}</select></label>
            <label className={ui.wide}>Details<textarea required rows={9} value={content} onChange={(event) => setContent(event.target.value)} placeholder={editing.hint ?? "Write it the way you would tell a customer."} /></label>
          </div>
          {category === "internal_sop" && <p className={s.note}>J10 never shows this to customers.</p>}
          {error && <p className={ui.error} role="alert">{error}</p>}
          <div className={ui.sheetFoot}>
            {doc && (
              <button type="button" className={`${ui.danger} ${s.remove}`} disabled={busy} onClick={() => window.confirm(`Delete “${doc.title}”? This cannot be undone.`) && void run(() => call(`/api/knowledge/${doc.id}`, "DELETE"))}>Delete</button>
            )}
            <button type="button" className={ui.plain} onClick={onClose}>Cancel</button>
            <button type="submit" className="j10-gold-button" disabled={busy || !title.trim() || !content.trim()}>{busy ? "Saving…" : "Save"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
