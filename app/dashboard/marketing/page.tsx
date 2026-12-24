"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Plus, X } from "lucide-react";

import J10Buddy from "@/components/brand/J10Buddy";
import J10Face from "@/components/brand/J10Face";
import ui from "@/components/dashboard/ui.module.css";
import { CHANNEL_LABELS, SEGMENT_LABELS } from "@/lib/marketing/service";
import type { AudienceSegment, CampaignChannel, CampaignStatus, CopyVariation, MarketingCampaign, MarketingSummary } from "@/types/marketing";
import s from "./campaigns.module.css";

/** Only channels that can really send. Email needs the business's own domain first. */
const SENDABLE: CampaignChannel[] = ["whatsapp", "sms"];
const SEGMENTS: AudienceSegment[] = ["customers", "leads", "prospects", "all"];
const LIMIT = 1000;

const STATUS: Record<CampaignStatus, { label: string; tone?: string }> = {
  draft: { label: "Draft" },
  scheduled: { label: "Scheduled", tone: "info" },
  sending: { label: "Sending", tone: "info" },
  completed: { label: "Sent", tone: "good" },
  paused: { label: "Not sent", tone: "warn" },
};

const day = (value: string) => new Date(value).toLocaleDateString([], { month: "short", day: "numeric" });
const withName = (text: string) => text.replace(/\{\{\s*name\s*\}\}/gi, "Maria");
const isSent = (campaign: MarketingCampaign) => campaign.status === "completed" || campaign.status === "sending";

async function call(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || "That did not work. Try again.");
  return data;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "That did not work. Try again.");

type Draft = { campaign?: MarketingCampaign; channel: CampaignChannel; segment: AudienceSegment; message: string };

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<MarketingCampaign[]>([]);
  const [audience, setAudience] = useState<MarketingSummary["audienceCounts"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await call("/api/marketing/campaigns", "GET");
      setCampaigns(data.campaigns ?? []);
      setAudience(data.summary?.audienceCounts ?? null);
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

  function start(from?: MarketingCampaign) {
    setSuccess("");
    setDraft({
      campaign: from && !isSent(from) ? from : undefined,
      channel: from?.channel ?? "whatsapp",
      segment: from?.audience_segment ?? "customers",
      message: from?.message_template ?? "",
    });
  }

  function done(message: string) {
    setDraft(null);
    setSuccess(message);
    void load();
  }

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Campaigns</h1>
          <p>Send one message to many customers.</p>
        </div>
        {campaigns.length > 0 && <button type="button" className="j10-gold-button" onClick={() => start()}><Plus size={17} /> New message</button>}
      </header>

      {success && <p className={ui.good} role="status">{success}</p>}

      <div className={s.list}>
        {loading ? (
          <div aria-hidden="true">{[0, 1, 2].map((row) => <div key={row} className={ui.skeleton} />)}</div>
        ) : loadFailed ? (
          <div className={`${ui.panel} ${ui.empty}`}>
            <h2>Your campaigns did not load</h2>
            <p>Check your connection and try again.</p>
            <button type="button" className={ui.plain} onClick={() => void load()}>Try again</button>
          </div>
        ) : campaigns.length === 0 ? (
          <div className={`${ui.panel} ${ui.empty}`}>
            <J10Buddy mood="work" size={104} />
            <h2>Bring customers back</h2>
            <p>Tell them about an offer, a free slot, or something new. J10 can help you write it.</p>
            <button type="button" className="j10-gold-button" onClick={() => start()}>Write a message</button>
          </div>
        ) : (
          <div className={`${ui.panel} ${ui.rows}`}>
            {campaigns.map((campaign) => (
              <button key={campaign.id} type="button" className={s.row} onClick={() => start(campaign)}>
                <span className={s.text}>
                  <strong>{campaign.name}</strong>
                  <span>{campaign.message_template}</span>
                </span>
                <span className={s.meta}>{CHANNEL_LABELS[campaign.channel]} · {SEGMENT_LABELS[campaign.audience_segment]}</span>
                <span className={s.state}>
                  <span className={ui.tag} data-tone={STATUS[campaign.status].tone}>
                    {campaign.status === "completed" ? `Sent to ${campaign.sent_count.toLocaleString()}` : STATUS[campaign.status].label}
                  </span>
                  <small>{day(campaign.completed_at ?? campaign.created_at)}</small>
                </span>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>

      {draft && <Composer draft={draft} audience={audience} onClose={() => setDraft(null)} onDone={done} onChanged={load} />}
    </div>
  );
}

function Composer({
  draft,
  audience,
  onClose,
  onDone,
  onChanged,
}: {
  draft: Draft;
  audience: MarketingSummary["audienceCounts"] | null;
  onClose: () => void;
  onDone: (message: string) => void;
  onChanged: () => void;
}) {
  const [campaign, setCampaign] = useState(draft.campaign);
  const [channel, setChannel] = useState<CampaignChannel>(campaign || SENDABLE.includes(draft.channel) ? draft.channel : "whatsapp");
  const [segment, setSegment] = useState(draft.segment);
  const [message, setMessage] = useState(draft.message);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "send" | "write" | "delete">("");
  const [error, setError] = useState("");
  const [helping, setHelping] = useState(false);
  const [idea, setIdea] = useState("");
  const [options, setOptions] = useState<CopyVariation[]>([]);

  const locked = Boolean(campaign);
  const canSend = SENDABLE.includes(channel);
  const people = audience?.[segment];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  /** The first words of the message are its name in the list. */
  const title = () => message.replace(/,?\s*\{\{\s*name\s*\}\}/gi, "").trim().replace(/\s+/g, " ").slice(0, 60);

  async function run(kind: typeof busy, action: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    setError("");
    try {
      await action();
    } catch (reasonOfFailure) {
      setError(reason(reasonOfFailure));
      setConfirming(false);
    } finally {
      setBusy("");
    }
  }

  async function save() {
    if (campaign) {
      const data = await call(`/api/marketing/campaigns/${campaign.id}`, "PATCH", { message_template: message.trim() });
      return data.campaign as MarketingCampaign;
    }
    const data = await call("/api/marketing/campaigns", "POST", { name: title(), channel, audience_segment: segment, message_template: message.trim() });
    setCampaign(data.campaign);
    onChanged();
    return data.campaign as MarketingCampaign;
  }

  const send = () => run("send", async () => {
    // Saved first, so nothing is lost if sending fails.
    const saved = await save();
    const data = await call("/api/marketing/broadcast", "POST", { campaignId: saved.id });
    onDone(data.message);
  });

  return (
    <div className={ui.shade} onMouseDown={(event) => event.target === event.currentTarget && !busy && !message && onClose()}>
      <section className={ui.sheet} role="dialog" aria-modal="true" aria-label="Message">
        <header className={ui.sheetHead}>
          <div><h2>{campaign ? "Edit message" : "New message"}</h2></div>
          <button type="button" className={ui.quietButton} onClick={onClose} aria-label="Close"><X size={19} /></button>
        </header>

        <div className={ui.sheetBody}>
          <div className={ui.form}>
            <label>
              Send to
              <select value={segment} disabled={locked} onChange={(event) => setSegment(event.target.value as AudienceSegment)}>
                {SEGMENTS.map((item) => <option key={item} value={item}>{SEGMENT_LABELS[item]}{audience ? ` (${audience[item]})` : ""}</option>)}
              </select>
            </label>
            <label>
              By
              <select value={channel} disabled={locked} onChange={(event) => setChannel(event.target.value as CampaignChannel)}>
                {(canSend ? SENDABLE : [channel]).map((item) => <option key={item} value={item}>{CHANNEL_LABELS[item]}</option>)}
              </select>
            </label>
          </div>

          <label className={`${ui.field} ${s.message}`}>
            Message
            <textarea rows={6} maxLength={LIMIT} value={message} onChange={(event) => { setMessage(event.target.value); setConfirming(false); }} placeholder="Hi {{name}}, we have two free spots this Friday. Want one?" />
          </label>
          <div className={s.tools}>
            <button type="button" onClick={() => setHelping((open) => !open)} aria-expanded={helping}><J10Face size={22} mood="focused" /> Write it with J10</button>
            <button type="button" onClick={() => setMessage((text) => `${text}${text && !text.endsWith(" ") ? " " : ""}{{name}}`.slice(0, LIMIT))}>Add first name</button>
          </div>

          {helping && (
            <form
              className={`${s.helper} ${ui.enter}`}
              onSubmit={(event) => {
                event.preventDefault();
                if (!idea.trim()) return;
                void run("write", async () => {
                  const data = await call("/api/marketing/generate-copy", "POST", { objective: idea.trim(), channel, tone: "Friendly and clear", targetAudience: segment });
                  setOptions(data.result?.variations ?? []);
                });
              }}
            >
              <label className={ui.field}>
                What is it about?
                <input value={idea} onChange={(event) => setIdea(event.target.value)} maxLength={300} placeholder="20% off haircuts until Sunday" />
              </label>
              <button type="submit" className={ui.plain} disabled={Boolean(busy) || !idea.trim()}>{busy === "write" ? "Writing…" : options.length ? "Write again" : "Write"}</button>
              {options.map((option) => (
                <button key={option.id} type="button" className={s.option} onClick={() => { setMessage(option.fullCopy.slice(0, LIMIT)); setHelping(false); setConfirming(false); }}>
                  {option.fullCopy}
                  <b>Use this</b>
                </button>
              ))}
            </form>
          )}

          {!helping && /\{\{\s*name\s*\}\}/i.test(message) && <p className={s.preview}><span>Maria will read</span>{withName(message)}</p>}

          <p className={s.rules}>
            {canSend
              ? `Only people who agreed to get offers will receive it.${channel === "whatsapp" ? " On WhatsApp they must also have written to you in the last 24 hours." : ""}`
              : `${CHANNEL_LABELS[channel]} cannot be sent from J10 yet. You can keep it as a draft.`}
          </p>

          {error && <p className={ui.error} role="alert">{error}</p>}

          <div className={ui.sheetFoot}>
            {campaign && !confirming && (
              <button
                type="button"
                className={`${ui.danger} ${s.remove}`}
                disabled={Boolean(busy)}
                onClick={() => window.confirm("Delete this message?") && void run("delete", async () => {
                  await call(`/api/marketing/campaigns/${campaign.id}`, "DELETE");
                  onDone("Message deleted.");
                })}
              >
                Delete
              </button>
            )}
            <button
              type="button"
              className={ui.plain}
              disabled={Boolean(busy) || !message.trim()}
              onClick={() => (confirming ? setConfirming(false) : void run("save", async () => { await save(); onDone("Draft saved."); }))}
            >
              {confirming ? "Not yet" : busy === "save" ? "Saving…" : "Save draft"}
            </button>
            {canSend && (
              <button type="button" className="j10-gold-button" disabled={Boolean(busy) || !message.trim()} onClick={() => (confirming ? void send() : setConfirming(true))}>
                {busy === "send" ? "Sending…" : confirming ? `Yes, send${people === undefined ? "" : ` to up to ${people.toLocaleString()}`}` : "Send"}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
