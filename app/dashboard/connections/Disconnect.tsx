"use client";

import { useEffect, useState } from "react";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import type { Channel } from "./page";
import s from "./connections.module.css";

const AFTER: Partial<Record<Channel["kind"], string>> = {
  whatsapp: "J10 stops answering on WhatsApp. Your conversations and customers stay.",
  bot: "J10 stops answering on Telegram and your customer link stops working. Your conversations and customers stay. Connect again and the same link works.",
  business: "J10 stops answering in your Telegram Business chats. Your customers stay.",
  calendar: "J10 stops reading your calendar and adding bookings to it. Events already there stay.",
  webchat: "The chat button disappears from your website and the link closes, also in your QR sign and automatic replies. Your conversations and customers stay. Connect again and the same code works.",
  twilio: "J10 stops answering texts and missed calls. Your conversations and customers stay.",
};

export default function Disconnect({ channel, onClose, onChanged }: { channel: Channel; onClose: () => void; onChanged: () => void }) {
  const business = channel.kind === "business";
  const [token, setToken] = useState("");
  const [messages, setMessages] = useState<number | null>(null);
  const [erase, setErase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  // Telegram Business can also erase its messages, so the server first issues a single-use permission.
  useEffect(() => {
    if (!business) return;
    let current = true;
    void (async () => {
      try {
        const response = await fetch(`/api/integrations/telegram/disconnect?businessConnectionId=${encodeURIComponent(channel.id!)}`);
        const data = await response.json();
        if (!response.ok || !data.token) throw new Error(data.error);
        if (!current) return;
        setToken(data.token);
        setMessages(data.preview?.messagesCount ?? null);
      } catch {
        if (current) setError("This could not be prepared. Close the window and try again.");
      }
    })();
    return () => { current = false; };
  }, [business, channel.id]);

  async function disconnect() {
    setBusy(true);
    setError("");
    const [url, method, body] = business
      ? ["/api/integrations/telegram/disconnect", "POST", { deleteMessages: erase, token, businessConnectionId: channel.id }]
      : channel.kind === "webchat"
        ? ["/api/web-chat", "PATCH", { on: false }]
      : channel.kind === "whatsapp"
        ? ["/api/integrations/whatsapp/disconnect", "POST", { integrationId: channel.id, reason: "Disconnected in Connections" }]
        : [`/api/integrations/${channel.id}`, "PATCH", { status: "disconnected", reason: "Disconnected in Connections" }];
    try {
      const response = await fetch(url as string, { method: method as string, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "It is still connected. Try again.");
      setDone(business
        ? "J10 has stopped answering. To finish, open Telegram: Settings, Telegram Business, Chatbots, and remove the bot."
        : `${channel.name} is disconnected.`);
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "It is still connected. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={done ? channel.name : `Disconnect ${channel.name}?`} onClose={onClose}>
      {done ? (
        <>
          <p className={ui.good}>{done}</p>
          <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" onClick={onClose}>Done</button></div>
        </>
      ) : (
        <>
          <p className={s.text}>{AFTER[channel.kind]}</p>
          {business && (
            <label className={s.check}>
              <input type="checkbox" checked={erase} onChange={(event) => setErase(event.target.checked)} />
              Also delete {messages === null ? "the messages" : `the ${messages} messages`} from this connection. This cannot be undone.
            </label>
          )}
          {error && <p role="alert" className={ui.error}>{error}</p>}
          <div className={ui.sheetFoot}>
            <button type="button" className={ui.plain} onClick={onClose}>Keep it</button>
            <button type="button" className={`${ui.plain} ${ui.danger}`} disabled={busy || (business && !token)} onClick={() => void disconnect()}>{busy ? "Disconnecting…" : "Disconnect"}</button>
          </div>
        </>
      )}
    </Sheet>
  );
}
