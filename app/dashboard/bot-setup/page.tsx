"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";

import AiOperatorPage from "@/app/dashboard/ai-operator/page";
import J10Buddy from "@/components/brand/J10Buddy";
import J10Face from "@/components/brand/J10Face";
import J10ThinkingState from "@/components/dashboard/J10ThinkingState";
import ui from "@/components/dashboard/ui.module.css";
import { INDUSTRY_OPTIONS, INDUSTRY_PACKS, industryId, type IndustryPack } from "@/lib/industries/packs";
import { bookingSettings, stripeLink, type BookingSettings } from "@/lib/booking/settings";
import type { BookingState } from "@/lib/booking/flow";
import BookingRules, { BAD_DEPOSIT_LINK, Switch } from "./BookingRules";
import s from "./receptionist.module.css";

type ServiceItem = { name: string; price: string; duration?: string; description: string };
type FaqItem = { question: string; answer: string };

type BotConfigForm = {
  industry: string;
  business_name: string;
  description: string;
  services: ServiceItem[];
  pricing_details: string;
  business_hours: string;
  timezone: string;
  faqs: FaqItem[];
  booking_link: string;
  tone: string;
  supported_languages: string[];
  escalation_instructions: string;
  welcome_message: string;
  ai_enabled: boolean;
  privacy_policy_url: string;
  /** Missing until the database has the booking update. Then nothing about it is sent back. */
  booking?: BookingSettings;
  missed_call_text?: boolean;
};

type ChatMessage = { fromCustomer?: boolean; failed?: boolean; text: string };

const LANGUAGES = ["English", "Spanish", "French", "German", "Italian", "Portuguese", "Arabic"];
const TONES = [
  { value: "professional", label: "Professional" },
  { value: "friendly", label: "Warm and friendly" },
  { value: "luxury", label: "Elegant" },
  { value: "casual", label: "Relaxed" },
  { value: "direct", label: "Short and direct" },
];
const TABS = [
  { id: "business", label: "Business" },
  { id: "services", label: "Services" },
  { id: "booking", label: "Booking" },
  { id: "questions", label: "Questions" },
] as const;
const TRY = ["What do you offer?", "How much is it?", "Can I book for tomorrow?", "¿Hablan español?"];

export default function ReceptionistPage() {
  const wanted = useSearchParams().get("tab");
  return wanted === "operator" ? <AiOperatorPage /> : <Receptionist start={TABS.find(({ id }) => id === wanted)?.id} />;
}

function Receptionist({ start = "business" }: { start?: (typeof TABS)[number]["id"] }) {
  const [form, setForm] = useState<BotConfigForm | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tab, setTab] = useState(start);
  const [changed, setChanged] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const edits = useRef(0);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const response = await fetch("/api/bot/config", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !data.success || !data.config) throw new Error("load failed");
      const saved = data.config;
      setForm({
        industry: industryId(saved.industry),
        business_name: saved.business_name || data.brandName || "",
        description: saved.description || "",
        services: Array.isArray(saved.services) ? saved.services : [],
        pricing_details: saved.pricing_details || "",
        business_hours: saved.business_hours || "",
        timezone: saved.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        faqs: Array.isArray(saved.faqs) ? saved.faqs : [],
        booking_link: saved.booking_link || "",
        tone: saved.tone || "professional",
        supported_languages: saved.supported_languages || ["English"],
        escalation_instructions: saved.escalation_instructions || "",
        welcome_message: saved.welcome_message || "",
        ai_enabled: saved.ai_enabled !== false,
        privacy_policy_url: saved.privacy_policy_url || "",
        booking: bookingSettings(saved.booking),
        missed_call_text: saved.missed_call_text !== false,
      });
    } catch {
      // No form is shown: saving an empty one would erase the real settings.
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  if (!form) {
    return (
      <div className={ui.page}>
        {loadFailed ? (
          <div className={`${ui.panel} ${ui.empty}`}>
            <h2>Your settings did not load</h2>
            <p>They are safe. Check your connection and try again.</p>
            <button type="button" className={ui.plain} onClick={() => void load()}>Try again</button>
          </div>
        ) : (
          <J10ThinkingState label="Opening your receptionist" />
        )}
      </div>
    );
  }

  const set = (values: Partial<BotConfigForm>) => {
    edits.current += 1;
    setForm((current) => (current ? { ...current, ...values } : current));
    setChanged(true);
    setNotice(null);
  };
  const setService = (index: number, values: Partial<ServiceItem>) =>
    set({ services: form.services.map((service, i) => (i === index ? { ...service, ...values } : service)) });
  const setFaq = (index: number, values: Partial<FaqItem>) =>
    set({ faqs: form.faqs.map((faq, i) => (i === index ? { ...faq, ...values } : faq)) });
  const blankService = (name = ""): ServiceItem => ({ name, price: "", duration: "", description: "" });

  async function save(form: BotConfigForm) {
    if (form.services.some((service) => !service.name.trim() && (service.price || service.description || service.duration))) {
      setNotice({ text: "One service has no name. Add it, or remove the service.", bad: true });
      return;
    }
    if (form.booking?.hours.some((ranges) => ranges.some(([start, end], index) => start >= end || (ranges[index + 1]?.[0] ?? 1440) < end))) {
      setNotice({ text: "Check the booking hours. A day closes before it opens, or two times overlap.", bad: true });
      return;
    }
    if (form.booking?.depositLink.trim() && !stripeLink(form.booking.depositLink)) {
      setNotice({ text: `Check the deposit link in Booking. ${BAD_DEPOSIT_LINK}`, bad: true });
      return;
    }
    if (form.booking?.enabled && !form.booking.hours.some((ranges) => ranges.length)) {
      setNotice({ text: "Booking is on but every day is closed. Open at least one day.", bad: true });
      return;
    }
    if (form.faqs.some((faq) => Boolean(faq.question.trim()) !== Boolean(faq.answer.trim()))) {
      setNotice({ text: "One question is missing its question or its answer.", bad: true });
      return;
    }
    const values = { ...form, services: form.services.filter((service) => service.name.trim()), faqs: form.faqs.filter((faq) => faq.question.trim()) };
    const version = edits.current;
    setSaving(true);
    setNotice(null);
    try {
      const response = await fetch("/api/bot/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error);
      // Something typed while saving is still unsaved.
      if (edits.current === version) {
        setForm(values);
        setChanged(false);
      }
      setNotice({ text: "Saved. J10 uses this from now on." });
    } catch (error) {
      setNotice({ text: (error instanceof Error && error.message) || "That did not save. Try again.", bad: true });
    } finally {
      setSaving(false);
    }
  }

  const pack: IndustryPack = INDUSTRY_PACKS[industryId(form.industry)];
  const suggested = pack.services.filter((name) => !form.services.some((service) => service.name.trim().toLowerCase() === name.toLowerCase()));
  const missing = [!form.business_hours.trim() && "your hours", form.services.length === 0 && "your services"].filter(Boolean).join(" and ");

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>AI Receptionist</h1>
          <p>Tell J10 about your business. It answers your customers with this.</p>
        </div>
        <div className={ui.actions}>
          <button type="button" role="switch" aria-checked={form.ai_enabled} className={s.power} disabled={saving} onClick={() => set({ ai_enabled: !form.ai_enabled })}>
            <J10Face size={24} mood={form.ai_enabled ? "friendly" : "focused"} />
            {form.ai_enabled ? "Answering" : "Paused"}
            <i />
          </button>
          <button type="button" className="j10-gold-button" disabled={saving || !changed} onClick={() => void save(form)}>{saving ? "Saving…" : changed ? "Save" : "Saved"}</button>
        </div>
      </header>

      {notice && <p className={notice.bad ? ui.error : ui.good} role={notice.bad ? "alert" : "status"}>{notice.text}</p>}
      {missing && <p className={s.missing}>Add {missing}. Until then J10 tells customers it does not have that information.</p>}

      <div className={s.columns}>
        <div>
          <div className={`${ui.segment} ${s.tabs}`} role="tablist" aria-label="Settings">
            {TABS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>)}
          </div>

          <div key={tab} className={`${ui.panel} ${ui.enter} ${s.panel}`}>
            {tab === "business" && (
              <div className={ui.form}>
                <label>Business name<input value={form.business_name} onChange={(event) => set({ business_name: event.target.value })} /></label>
                <label>
                  Type of business
                  <select value={form.industry} onChange={(event) => set({ industry: event.target.value })}>
                    {INDUSTRY_OPTIONS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>
                {pack.notice && <p className={`${ui.wide} ${s.warn}`}>{pack.notice}</p>}
                <label className={ui.wide}>What you do<textarea rows={3} value={form.description} onChange={(event) => set({ description: event.target.value })} placeholder="One or two sentences, the way you say it to a customer." /></label>
                <label>Hours<input value={form.business_hours} onChange={(event) => set({ business_hours: event.target.value })} placeholder="Mon to Fri, 9 to 6" /></label>
                <label>Time zone<select value={form.timezone} onChange={(event) => set({ timezone: event.target.value })}>{[...new Set([form.timezone, ...Intl.supportedValuesOf("timeZone")])].map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</select></label>
                <label>How J10 sounds<select value={form.tone} onChange={(event) => set({ tone: event.target.value })}>{TONES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                <fieldset className={ui.wide}>
                  <legend>Languages</legend>
                  {LANGUAGES.map((language) => {
                    const on = form.supported_languages.includes(language);
                    return (
                      <button
                        key={language}
                        type="button"
                        aria-pressed={on}
                        // At least one language always stays on.
                        disabled={on && form.supported_languages.length === 1}
                        onClick={() => set({ supported_languages: on ? form.supported_languages.filter((item) => item !== language) : [...form.supported_languages, language] })}
                      >
                        {language}
                      </button>
                    );
                  })}
                </fieldset>
              </div>
            )}

            {tab === "services" && (
              <>
                {form.services.map((service, index) => (
                  <div key={index} className={s.item}>
                    <div className={s.service}>
                      <input value={service.name} onChange={(event) => setService(index, { name: event.target.value })} placeholder="Service" aria-label="Service name" />
                      <input value={service.price} onChange={(event) => setService(index, { price: event.target.value })} placeholder="Price" aria-label="Price" />
                      <input value={service.duration || ""} onChange={(event) => setService(index, { duration: event.target.value })} placeholder="How long" aria-label="How long it takes" />
                      <input value={service.description} onChange={(event) => setService(index, { description: event.target.value })} placeholder="What is included (optional)" aria-label="What is included" />
                    </div>
                    <button type="button" className={ui.quietButton} onClick={() => set({ services: form.services.filter((_, i) => i !== index) })} aria-label={`Remove ${service.name || "service"}`}><Trash2 size={17} /></button>
                  </div>
                ))}
                <button type="button" className={ui.plain} onClick={() => set({ services: [...form.services, blankService()] })}><Plus size={16} /> Add a service</button>
                {suggested.length > 0 && (
                  <div className={s.suggest}>
                    <span>Common for you:</span>
                    {suggested.map((name) => <button key={name} type="button" onClick={() => set({ services: [...form.services, blankService(name)] })}>{name}</button>)}
                  </div>
                )}
                <label className={`${ui.field} ${s.gap}`}>Anything else about prices<textarea rows={2} value={form.pricing_details} onChange={(event) => set({ pricing_details: event.target.value })} placeholder="Deposits, travel fees, how you take payment." /></label>
              </>
            )}

            {tab === "booking" && (
              <div className={ui.form}>
                {form.booking && <BookingRules rules={form.booking} services={form.services} onChange={(booking) => set({ booking })} />}
                <Switch on={form.missed_call_text !== false} label="Text back missed calls" hint="Works once your text number is active. At most one text a day to the same caller." onChange={(on) => set({ missed_call_text: on })} />
                <label className={ui.wide}>Booking page<input type="url" value={form.booking_link} onChange={(event) => set({ booking_link: event.target.value })} placeholder="https://" /><small>{form.booking?.enabled ? "Leave this empty while J10 books for you." : "If you already use a booking page, J10 sends customers there."}</small></label>
                <label className={ui.wide}>When someone asks for a person<input value={form.escalation_instructions} onChange={(event) => set({ escalation_instructions: event.target.value })} /><small>J10 stops answering that customer and the conversation waits for you.</small></label>
                <label className={ui.wide}>First message<textarea rows={2} value={form.welcome_message} onChange={(event) => set({ welcome_message: event.target.value })} placeholder="Leave this empty and J10 writes its own welcome." /></label>
                <label className={ui.wide}>Privacy policy<input type="url" value={form.privacy_policy_url} onChange={(event) => set({ privacy_policy_url: event.target.value })} placeholder="https://" /></label>
              </div>
            )}

            {tab === "questions" && (
              <>
                {form.faqs.map((faq, index) => (
                  <div key={index} className={s.item}>
                    <div className={s.faq}>
                      <input value={faq.question} onChange={(event) => setFaq(index, { question: event.target.value })} placeholder="What customers ask" aria-label="Question" />
                      <textarea rows={2} value={faq.answer} onChange={(event) => setFaq(index, { answer: event.target.value })} placeholder="What you answer" aria-label="Answer" />
                    </div>
                    <button type="button" className={ui.quietButton} onClick={() => set({ faqs: form.faqs.filter((_, i) => i !== index) })} aria-label="Remove question"><Trash2 size={17} /></button>
                  </div>
                ))}
                {!form.faqs.length && <p className={s.none}>Write down the questions you hear every week. J10 will answer them your way.</p>}
                <button type="button" className={ui.plain} onClick={() => set({ faqs: [...form.faqs, { question: "", answer: "" }] })}><Plus size={16} /> Add a question</button>
              </>
            )}
          </div>
        </div>

        <TryIt form={form} />
      </div>
    </div>
  );
}

/** A private chat with the receptionist, using what is on screen even before it is saved. */
function TryIt({ form }: { form: BotConfigForm }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const round = useRef(0);
  const booking = useRef<BookingState | null>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  async function ask(value: string) {
    const question = value.trim();
    if (!question || busy) return;
    const current = round.current;
    const history = messages.filter((message) => !message.failed).slice(-8).map((message) => ({ role: message.fromCustomer ? "user" : "model", text: message.text }));
    setMessages((list) => [...list, { fromCustomer: true, text: question }]);
    setText("");
    setBusy(true);
    let reply: ChatMessage;
    try {
      const response = await fetch("/api/bot/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageText: question, history, draftConfig: form, bookingState: booking.current }),
      });
      const data = await response.json();
      if (round.current === current && data.bookingState !== undefined) booking.current = data.bookingState;
      reply = response.ok && data.success ? { text: data.replyText } : { failed: true, text: data.error || "J10 could not answer. Try again." };
    } catch {
      reply = { failed: true, text: "No connection. Try again." };
    }
    if (round.current !== current) return;
    setMessages((list) => [...list, reply]);
    setBusy(false);
  }

  return (
    <aside className={`${ui.panel} ${s.chat}`}>
      <header>
        <div><strong>Try it</strong><small>You are the customer. Nothing is sent.</small></div>
        {messages.length > 0 && (
          <button type="button" className={ui.quietButton} onClick={() => { round.current += 1; booking.current = null; setMessages([]); setBusy(false); }} aria-label="Start over"><RotateCcw size={17} /></button>
        )}
      </header>
      <div className={s.log} ref={log} role="log" aria-live="polite">
        {messages.length === 0 && (
          <div className={s.start}>
            <J10Buddy mood="wave" size={96} />
            {TRY.map((question) => <button key={question} type="button" onClick={() => void ask(question)}>{question}</button>)}
          </div>
        )}
        {messages.map((message, index) => (
          <p key={index} data-customer={message.fromCustomer || undefined} data-bad={message.failed || undefined}>{message.text}</p>
        ))}
        {busy && <p className={s.wait} aria-label="J10 is writing"><i /><i /><i /></p>}
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void ask(text); }}>
        <input value={text} onChange={(event) => setText(event.target.value)} maxLength={500} placeholder="Write as a customer" aria-label="Message" />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Send"><ArrowUp size={18} strokeWidth={2.4} /></button>
      </form>
    </aside>
  );
}
