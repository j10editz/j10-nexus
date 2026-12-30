"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";

import IntegrationBrandLogo from "@/components/integrations/IntegrationBrandLogo";
import TwilioConnectModal from "@/components/integrations/TwilioConnectModal";
import ui from "@/components/dashboard/ui.module.css";
import { WhatsAppConnectionChoice } from "@/components/whatsapp/WhatsAppConnectionChoice";
import type { NumberStatus } from "@/lib/sms/number-request";
import { getTelegramCustomerLink } from "@/lib/telegram/customer-link";
import AutoReplySheet from "./AutoReplySheet";
import { useCopy } from "./CopyLink";
import Disconnect from "./Disconnect";
import TelegramConnect from "./TelegramConnect";
import GoogleSheet from "./GoogleSheet";
import WebChatSheet from "./WebChatSheet";
import s from "./connections.module.css";

export interface Channel {
  kind: "whatsapp" | "bot" | "business" | "twilio" | "calendar" | "webchat" | "facebook" | "whatsapp-reply" | "google";
  logo: "webchat" | "messenger" | "whatsapp" | "telegram" | "twilio" | "googlecalendar" | "googlebusiness";
  id?: string;
  name: string;
  /** on: J10 answers here. fix: connected, but the owner must do something. off: not connected. guide: the owner turns it on inside the other app, so J10 cannot know. wait: phone carriers have not approved yet. */
  state: "on" | "fix" | "off" | "guide" | "wait";
  detail: string;
  customerLink?: string;
  /** The short address of the website chat. */
  path?: string;
  /** The business runs its own Telegram bot instead of J10's. */
  ownBot?: boolean;
}

const STATE = { on: ["good", "Connected"], fix: ["warn", "Needs attention"], off: ["", "Not connected"], guide: ["", ""], wait: ["warn", "Getting ready"] } as const;
const FACEBOOK: Channel = { kind: "facebook", logo: "messenger", name: "Facebook and Instagram", state: "guide", detail: "New messages get an automatic reply that sends the customer to J10." };

const GOOGLE: Channel = { kind: "google", logo: "googlebusiness", name: "Google profile", state: "guide", detail: "Add a Chat button to your business on Google, for free." };

async function read(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok || data.success === false) throw new Error(data.error);
  return data;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- four APIs without shared response types */
function whatsappChannel(wa: any, qr: any): Channel {
  const base = { kind: "whatsapp", logo: "whatsapp", name: "WhatsApp", id: wa?.id } as const;
  // A QR link lives on the owner's phone, so it is ended there and has no Disconnect here.
  if ((!wa || ["not_connected", "disconnected"].includes(wa.status)) && qr?.status === "connected") {
    return { ...base, id: undefined, state: "on", detail: "QR link, for testing. To end it, open WhatsApp on your phone: Linked devices." };
  }
  if (!wa || ["not_connected", "disconnected"].includes(wa.status)) return { ...FACEBOOK, kind: "whatsapp-reply", logo: "whatsapp", name: "WhatsApp" };
  const number = wa.maskedPhone || wa.wabaName || "Your business number";
  if (["expired", "revoked", "reconnect_required"].includes(wa.credentialState)) return { ...base, state: "fix", detail: "WhatsApp ended the permission. Connect it again." };
  if (wa.status === "connecting") return { ...base, state: "fix", detail: "Not finished. Connect it again to complete the setup." };
  if (wa.status !== "active") return { ...base, state: "fix", detail: "WhatsApp reports a problem. Connect it again." };
  if (wa.credentialState === "expiring_soon") {
    const until = wa.credentialExpiresAt ? ` on ${new Date(wa.credentialExpiresAt).toLocaleDateString()}` : " soon";
    return { ...base, state: "fix", detail: `${number}. The permission ends${until}. Connect it again before then.` };
  }
  return { ...base, state: "on", detail: wa.aiReceptionistEnabled ? number : `${number}. J10 is not answering here.` };
}

function botChannel(row: any): Channel {
  const base = { kind: "bot", logo: "telegram", name: "Telegram", id: row?.id ?? undefined } as const;
  const config = { ...row?.metadata, ...row?.public_configuration };
  if (row?.status === "connected") {
    return config.is_official === true
      ? { ...base, state: "on", detail: "J10 answers from its own bot, in your business name.", customerLink: getTelegramCustomerLink(row.id) }
      : { ...base, state: "on", detail: config.bot_username ? `@${config.bot_username}` : "Your own bot", customerLink: config.bot_username ? `https://t.me/${config.bot_username}` : undefined, ownBot: true };
  }
  if (["pending", "degraded", "error", "revoked"].includes(row?.status)) return { ...base, state: "fix", detail: "Not finished. Connect it again." };
  return { ...base, state: "off", detail: "Share a link and customers can write to you on Telegram." };
}

function twilioChannel(row: any, request: NumberStatus | null): Channel {
  const base = { kind: "twilio", logo: "twilio", name: "Text messages", id: row?.id ?? undefined } as const;
  if (request === "waiting" || (request === "requested" && row?.status === "connected")) return { ...base, state: "wait", detail: "Waiting for phone carriers. Texts start when they approve, in days or weeks." };
  if (row?.status === "connected") return { ...base, state: "on", detail: row.externalAccountId || "Your text number" };
  if (request === "requested") return { ...base, state: "wait", detail: "We have your details. We set up your number once your plan is paid." };
  if (["pending", "degraded", "error", "revoked"].includes(row?.status)) return { ...base, state: "fix", detail: "Not finished. Connect it again." };
  return { ...base, state: "off", detail: "Text back missed calls and answer texts. Your number is included, and we set it up." };
}

function webChatChannel(chat: any): Channel {
  const base = { kind: "webchat", logo: "webchat", name: "Website chat", id: chat.id ?? undefined, path: chat.path } as const;
  return chat.on
    ? { ...base, state: "on", detail: "J10 answers visitors on your website." }
    : { ...base, state: "off", detail: "A chat button and a quote form for your website. No website? Share a link." };
}

function calendarChannel(row: any): Channel {
  const base = { kind: "calendar", logo: "googlecalendar", name: "Google Calendar", id: row?.id ?? undefined } as const;
  if (row?.status === "connected") return { ...base, state: "on", detail: "J10 never books over your events, and adds each booking to your calendar. Wrong hour there? Fix the time zone in Google Calendar, Settings." };
  if (["degraded", "error", "revoked"].includes(row?.status)) return { ...base, state: "fix", detail: "Google ended the permission. Until you connect it again, new bookings wait for your approval." };
  return { ...base, state: "off", detail: "Keeps J10 from booking over your own events." };
}

function businessChannel(row: any): Channel {
  return {
    kind: "business", logo: "telegram", name: "Telegram Business", id: row.business_connection_id,
    state: row.can_reply && row.status === "active" ? "on" : "fix",
    detail: row.status === "local_disabled"
      ? "Stopped here. Remove the bot in Telegram too: Settings, Telegram Business, Chatbots."
      : row.can_reply ? (row.telegram_username ? `@${row.telegram_username}` : "Your Telegram Business account") : "Telegram does not let J10 reply. Allow it in Settings, Telegram Business, Chatbots.",
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default function ConnectionsPage() {
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [numberStatus, setNumberStatus] = useState<NumberStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [businessAvailable, setBusinessAvailable] = useState(false);
  const [open, setOpen] = useState<Channel["kind"] | null>(null);
  const [leaving, setLeaving] = useState<Channel | null>(null);

  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [all, business, whatsapp, webChat, number] = await Promise.all([
        read("/api/integrations"),
        read("/api/integrations/telegram/session"),
        read("/api/integrations/whatsapp/status"),
        read("/api/web-chat"),
        read("/api/text-number"),
      ]);
      const row = (provider: string) => all.integrations?.find((item: { provider: string }) => item.provider === provider);
      setBusinessAvailable(business.businessModeEnabled === true);
      setNumberStatus(number.status);
      setChannels([
        twilioChannel(row("twilio"), number.status),
        webChatChannel(webChat),
        FACEBOOK,
        GOOGLE,
        whatsappChannel(whatsapp.data, row("whatsapp")),
        ...(business.connection ? [businessChannel(business.connection)] : []),
        botChannel(row("telegram")),
        calendarChannel(row("google-calendar")),
      ]);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Google sends the owner back here with the result.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get("provider") !== "google-calendar") return;
    setNote(query.get("integration_oauth") === "success"
      ? { text: "Google Calendar is connected. In Google Calendar, Settings, check that the time zone is yours. Then turn on Take bookings in AI Receptionist, Booking." }
      : ["INTEGRATION_OAUTH_PERMISSION_MISSING", "INTEGRATION_OAUTH_PROVIDER_ERROR"].includes(query.get("integration_oauth_code") ?? "")
        ? { text: "Google Calendar was not connected. Try again, and allow both permissions Google asks for.", bad: true }
        : { text: "J10 could not finish connecting Google Calendar. Try again. If it happens twice, contact support.", bad: true });
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function connectCalendar() {
    setNote(null);
    let id = channels?.find((channel) => channel.kind === "calendar")?.id;
    try {
      if (!id) {
        const response = await fetch("/api/integrations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ providerId: "google-calendar", environment: "production" }) });
        const data = await response.json();
        if (!response.ok || !data.integration?.id) throw new Error(data.error);
        id = data.integration.id;
      }
      const url = `/api/integrations/${id}/oauth/authorize?returnTo=${encodeURIComponent("/dashboard/connections")}`;
      // Asked first, so a missing server setting shows a message here instead of a page of code.
      const check = await fetch(url, { redirect: "manual" });
      if (check.type !== "opaqueredirect") {
        const data = await check.json().catch(() => ({}));
        throw new Error(check.status === 404 ? "Only an owner or admin can connect the calendar." : data.error);
      }
      window.location.assign(url);
    } catch (error) {
      setNote({ text: (error instanceof Error && error.message) || "Google Calendar could not be opened. Try again.", bad: true });
    }
  }

  /** The automatic replies lead to the website chat, so it is turned on first. */
  async function connectWebChat(next: Channel["kind"]) {
    setNote(null);
    try {
      const response = await fetch("/api/web-chat", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: true }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error);
      await load();
      setOpen(next);
    } catch (error) {
      setNote({ text: (error instanceof Error && error.message) || "Website chat was not turned on. Try again.", bad: true });
    }
  }

  function connect(channel: Channel) {
    if (channel.kind === "calendar") void connectCalendar();
    else if (["webchat", "facebook", "whatsapp-reply"].includes(channel.kind) && webChat?.state === "off") void connectWebChat(channel.kind);
    else setOpen(channel.kind);
  }

  const close = useCallback(() => setOpen(null), []);
  const webChat = channels?.find((channel) => channel.kind === "webchat");
  const bot = channels?.find((channel) => channel.kind === "bot");

  return (
    <div className={ui.page}>
      <header className={ui.head}>
        <div>
          <h1>Connections</h1>
          <p>Where customers can reach you. J10 answers on every connected channel.</p>
        </div>
      </header>

      {failed && channels && <p className={ui.error} role="alert">This list could not be refreshed. <button type="button" onClick={() => void load()}><u>Try again</u></button></p>}

      {note && <p className={note.bad ? ui.error : ui.good} role={note.bad ? "alert" : "status"}>{note.text}</p>}

      <div className={s.list}>
        {channels ? (
          <div className={`${ui.panel} ${ui.rows}`}>
            {channels.map((channel) => <Row key={channel.kind} channel={channel} onConnect={() => connect(channel)} onDisconnect={() => setLeaving(channel)} />)}
          </div>
        ) : failed ? (
          <div className={`${ui.panel} ${ui.empty}`}>
            <h2>Your connections did not load</h2>
            <p>Nothing changed. Check your internet and try again.</p>
            <button type="button" className={ui.plain} onClick={() => void load()}>Try again</button>
          </div>
        ) : (
          <div aria-hidden="true">{[0, 1, 2].map((item) => <div key={item} className={ui.skeleton} />)}</div>
        )}
      </div>

      {open === "twilio" && <TwilioConnectModal status={numberStatus} onClose={close} onConnected={load} />}
      {open === "google" && <GoogleSheet onClose={close} />}
      {open === "webchat" && webChat?.id && webChat.path && <WebChatSheet id={webChat.id} path={webChat.path} onClose={close} />}
      {(open === "facebook" || open === "whatsapp-reply") && webChat?.path && <AutoReplySheet app={open === "facebook" ? "facebook" : "whatsapp"} link={`${window.location.origin}${webChat.path}`} onApproved={() => setOpen("whatsapp")} onClose={close} />}
      {open === "whatsapp" && <WhatsAppConnectionChoice onMetaSuccess={() => { close(); void load(); }} onDialog360Connected={() => void load()} onCancel={close} />}
      {(open === "bot" || open === "business") && <TelegramConnect integrationId={bot?.id} customerLink={bot?.state === "on" ? bot.customerLink : undefined} ownBot={bot?.ownBot} businessAvailable={businessAvailable} onClose={close} onChanged={load} />}
      {leaving && <Disconnect channel={leaving} onClose={() => setLeaving(null)} onChanged={load} />}
    </div>
  );
}

function Row({ channel, onConnect, onDisconnect }: { channel: Channel; onConnect: () => void; onDisconnect: () => void }) {
  const [copied, copy] = useCopy();
  const [tone, label] = STATE[channel.state];
  return (
    <div className={s.row}>
      <span className={s.logo}>{channel.logo === "webchat" ? <MessageCircle size={24} aria-hidden="true" /> : <IntegrationBrandLogo slug={channel.logo} name={channel.name} />}</span>
      <div className={s.about}>
        <strong>{channel.name}</strong>
        <p data-warn={channel.state === "fix" || undefined}>{channel.detail}</p>
      </div>
      {label && channel.state !== "off" && <span className={ui.tag} data-tone={tone}>{label}</span>}
      <div className={s.buttons}>
        {channel.customerLink && <button type="button" className={ui.plain} onClick={() => void copy(channel.customerLink!)}>{copied ? "Copied" : "Copy link"}</button>}
        {channel.state === "off" && <button type="button" className="j10-gold-button" onClick={onConnect}>Connect</button>}
        {["guide", "wait"].includes(channel.state) && <button type="button" className={ui.plain} onClick={onConnect}>{channel.state === "wait" ? "Details" : "Set up"}</button>}
        {channel.state === "fix" && channel.kind !== "business" && <button type="button" className={ui.plain} onClick={onConnect}>Connect again</button>}
        {channel.state === "on" && ["bot", "webchat"].includes(channel.kind) && <button type="button" className={ui.plain} onClick={onConnect}>Manage</button>}
        {channel.state !== "off" && channel.id && <button type="button" className={s.leave} onClick={onDisconnect}>Disconnect</button>}
      </div>
    </div>
  );
}
