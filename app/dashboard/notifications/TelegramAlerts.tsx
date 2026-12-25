"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

import { Switch } from "@/app/dashboard/bot-setup/BookingRules";
import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import s from "@/app/dashboard/connections/connections.module.css";

const API = "/api/owner-alerts/telegram";

async function ask(method: "GET" | "POST" | "DELETE") {
  const response = await fetch(API, { method, cache: "no-store" });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error);
  return data as { on?: boolean; link?: string };
}

/** Shown to owners and admins, the people J10 alerts. */
export default function TelegramAlerts() {
  const [on, setOn] = useState<boolean | null>(null);
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    ask("GET").then((data) => setOn(data.on === true)).catch(() => undefined);
  }, []);

  // The switch turns on only when Telegram has really answered.
  useEffect(() => {
    if (!link || on) return;
    const timer = setInterval(() => {
      ask("GET").then((data) => data.on && setOn(true)).catch(() => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [link, on]);

  async function change(next: boolean) {
    setFailed(false);
    try {
      if (!next) {
        await ask("DELETE");
        setOn(false);
        return;
      }
      const made = (await ask("POST")).link!;
      setQr(await QRCode.toString(made, { type: "svg", margin: 0 }));
      setLink(made);
    } catch {
      setFailed(true);
    }
  }

  if (on === null) return null;
  return (
    <>
      <Switch on={on} label="Alerts on your Telegram" hint="A message on your phone when a customer needs you or books." onChange={(next) => void change(next)} />
      {failed && <p className={ui.error} role="alert">That did not work. Try again.</p>}
      {link && (
        <Sheet title="Alerts on your Telegram" onClose={() => setLink("")}>
          {on ? (
            <>
              <p className={ui.good}>Connected. Your alerts will arrive on Telegram.</p>
              <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" onClick={() => setLink("")}>Done</button></div>
            </>
          ) : (
            <>
              <div className={s.qr} dangerouslySetInnerHTML={{ __html: qr }} />
              <ol className={s.steps}>
                <li>Scan this with your phone. On your phone already? Press <b>Open Telegram</b>.</li>
                <li>In Telegram, press <b>Start</b>.</li>
              </ol>
              <div className={ui.sheetFoot}>
                <a className="j10-gold-button" href={link} target="_blank" rel="noreferrer">Open Telegram</a>
              </div>
              <p className={ui.note}>This code is only for you and works for 15 minutes.</p>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
