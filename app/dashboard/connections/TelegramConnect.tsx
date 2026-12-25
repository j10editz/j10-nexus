"use client";

import { useEffect, useRef, useState } from "react";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import { getOfficialTelegramBindingLink } from "@/lib/telegram/official-binding-link";
import CopyLink from "./CopyLink";
import s from "./connections.module.css";

type Mode = "official" | "custom" | "business";

const reason = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

export default function TelegramConnect({ integrationId, customerLink, ownBot = false, businessAvailable, onClose, onChanged }: {
  /** The workspace's own Telegram row, when it has one. An existing row is updated, never duplicated. */
  integrationId?: string;
  customerLink?: string;
  ownBot?: boolean;
  businessAvailable: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [mode, setMode] = useState<Mode>(ownBot ? "custom" : "official");
  const [token, setToken] = useState("");
  const [groupId, setGroupId] = useState("");
  const [startLink, setStartLink] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [businessLink, setBusinessLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const closed = useRef(false);
  const officialLink = ownBot ? undefined : customerLink;

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      if (poll.current) clearInterval(poll.current);
    };
  }, []);

  async function connectBot() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/integrations/telegram/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode === "official" ? "activate_official" : "custom_token",
          token: mode === "custom" ? token : undefined,
          vipGroupChatId: groupId.trim() || undefined,
          integrationId,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Telegram could not be connected.");
      if (mode === "official") {
        // Single-use link: kept in memory only, and never opened unless it is really ours.
        const link = getOfficialTelegramBindingLink(data);
        if (!link) throw new Error("Telegram sent back a link we could not verify. Try again.");
        setStartLink(link);
      } else {
        setToken("");
        setDone("Your bot is connected.");
      }
      onChanged();
    } catch (failure) {
      setError(reason(failure, "Telegram could not be connected."));
    } finally {
      setBusy(false);
    }
  }

  async function startBusiness() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/integrations/telegram/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consentVersion: "2026.1" }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Telegram could not be reached.");
      if (closed.current) return;
      setBusinessLink(data.shareLink);
      // Only the server may say it is connected.
      poll.current = setInterval(async () => {
        try {
          const check = await (await fetch("/api/integrations/telegram/session")).json();
          if (!check.connected || !check.connection) return;
          if (poll.current) clearInterval(poll.current);
          setDone("Telegram Business is connected.");
          onChanged();
        } catch {
          // Try again on the next tick.
        }
      }, 3000);
    } catch (failure) {
      setError(reason(failure, "Telegram could not be reached."));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Sheet title="Telegram" onClose={onClose}>
        <p className={ui.good}>{done}</p>
        <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" onClick={onClose}>Done</button></div>
      </Sheet>
    );
  }

  const modes: [Mode, string][] = [["official", "J10 bot"], ["custom", "Your own bot"], ...(businessAvailable ? [["business", "Telegram Business"] as [Mode, string]] : [])];

  return (
    <Sheet title="Telegram" onClose={onClose}>
      <div className={`${ui.segment} ${s.tabs}`}>
        {modes.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => { setMode(id); setError(""); }}>{label}</button>
        ))}
      </div>

      {mode === "official" && (
        <>
          {officialLink && (
            <div className={s.box}>
              <strong>Your customer link</strong>
              <p>Put it on your website, your social pages or a QR code. It does not expire.</p>
              <CopyLink link={officialLink} />
            </div>
          )}
          {startLink ? (
            <>
              <ol className={s.steps}>
                <li>Open Telegram with the button below.</li>
                <li>Press <b>Start</b>.</li>
                <li>Come back here.</li>
              </ol>
              <div className={ui.sheetFoot}><a className="j10-gold-button" href={startLink} target="_blank" rel="noopener noreferrer">Open Telegram</a></div>
            </>
          ) : (
            <>
              <p className={s.text}>
                {ownBot
                  ? "This replaces your own bot. Your customers will need the new link."
                  : officialLink
                  ? "Connected. Want to test it from your own Telegram? Make a one-time link."
                  : "Nothing to set up. J10 answers from its own bot in your business name, and you get a link to share with customers."}
              </p>
              <details className={s.more}>
                <summary>I also run a paid Telegram group</summary>
                <label className={ui.field}>Group chat ID<input value={groupId} onChange={(event) => setGroupId(event.target.value)} placeholder="-1001234567890" /></label>
              </details>
              {error && <p role="alert" className={ui.error}>{error}</p>}
              <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" disabled={busy} onClick={() => void connectBot()}>{busy ? "Connecting…" : officialLink ? "Make a test link" : ownBot ? "Use the J10 bot instead" : "Connect"}</button></div>
            </>
          )}
        </>
      )}

      {mode === "custom" && (
        <form onSubmit={(event) => { event.preventDefault(); void connectBot(); }}>
          {ownBot && customerLink && <div className={s.box}><strong>Your customer link</strong><CopyLink link={customerLink} /></div>}
          {ownBot && <p className={s.text}>Connected. To use a different bot:</p>}
          <ol className={s.steps}>
            <li>In Telegram, open <b>@BotFather</b> and send <b>/newbot</b>.</li>
            <li>Choose a name. BotFather gives you a token.</li>
            <li>Paste the token here. It is stored encrypted.</li>
          </ol>
          <label className={ui.field}>Bot token<input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder="123456789:ABC…" /></label>
          {error && <p role="alert" className={ui.error}>{error}</p>}
          <div className={ui.sheetFoot}><button type="submit" className="j10-gold-button" disabled={busy || !token.trim()}>{busy ? "Connecting…" : "Connect"}</button></div>
        </form>
      )}

      {mode === "business" && (businessLink ? (
        <>
          <ol className={s.steps}>
            <li>Open Telegram with the button below and press <b>Start</b>.</li>
            <li>Go to <b>Settings, Telegram Business, Chatbots</b>.</li>
            <li>Add <b>@j10_nexus_leads_bot</b> and allow it to reply.</li>
          </ol>
          <p className={s.text} role="status">Waiting for Telegram. This window updates by itself.</p>
          <div className={ui.sheetFoot}><a className="j10-gold-button" href={businessLink} target="_blank" rel="noopener noreferrer">Open Telegram</a></div>
        </>
      ) : (
        <>
          <p className={s.text}>J10 answers inside your own Telegram Business account. Messages from chats active in the last 24 hours are sent to an AI service (Cloudflare) to write the reply. Phone numbers, emails and card numbers are removed first. Messages are kept for 90 days. Send /human in a chat to stop J10 there.</p>
          <label className={s.check}><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />I own or manage this business, and I agree to this use of an outside AI service.</label>
          {error && <p role="alert" className={ui.error}>{error}</p>}
          <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" disabled={busy || !agreed} onClick={() => void startBusiness()}>{busy ? "Connecting…" : "Continue"}</button></div>
        </>
      ))}
    </Sheet>
  );
}
