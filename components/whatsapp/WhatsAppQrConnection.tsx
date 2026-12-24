"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import s from "@/app/dashboard/connections/connections.module.css";

interface WhatsAppQrConnectionProps {
  onSuccess: () => void;
  onBack: () => void;
  onCancel: () => void;
}

/** Unofficial WhatsApp Web link. Test numbers only: WhatsApp may ban the number. */
export function WhatsAppQrConnection({ onSuccess, onBack, onCancel }: WhatsAppQrConnectionProps) {
  const [qrSvg, setQrSvg] = useState("");
  const [state, setState] = useState<"loading" | "waiting" | "ready" | "connected">("loading");
  const [phone, setPhone] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const finished = useRef(false);

  const check = useCallback(async () => {
    if (finished.current) return;
    try {
      const response = await fetch("/api/integrations/whatsapp/qr/session");
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "The code could not be loaded.");
      if (finished.current) return;
      setError("");
      setPhone(data.user?.phone || "");
      if (data.connected) {
        finished.current = true;
        setState("connected");
      } else if (data.qrSvg) {
        setQrSvg(data.qrSvg);
        setState("ready");
      } else {
        setState("waiting");
      }
    } catch (failure) {
      setState((current) => (current === "loading" ? "waiting" : current));
      setError(failure instanceof Error ? failure.message : "The code could not be loaded.");
    }
  }, []);

  useEffect(() => {
    void check();
    const timer = setInterval(() => void check(), 3000);
    return () => clearInterval(timer);
  }, [check]);

  async function confirm() {
    if (connecting) return;
    setConnecting(true);
    setError("");
    try {
      const response = await fetch("/api/integrations/whatsapp/qr/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: "baileys_live_session", phoneNumber: phone || "Live WhatsApp Web Device" }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "WhatsApp could not be connected.");
      finished.current = true;
      setState("connected");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "WhatsApp could not be connected.");
    } finally {
      setConnecting(false);
    }
  }

  return (
    <Sheet title="Scan with your phone" note="For testing. Use a number you can afford to lose." onClose={onCancel} onBack={onBack}>
      {state === "connected" ? (
        <>
          <p className={ui.good}>{phone ? `${phone} is linked.` : "Your phone is linked."}</p>
          <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" onClick={onSuccess}>Done</button></div>
        </>
      ) : (
        <>
          {state === "ready"
            ? <div className={s.qr} dangerouslySetInnerHTML={{ __html: qrSvg }} />
            : <div className={s.qr} data-empty="">{state === "loading" ? "Loading the code…" : "No code yet. The test link is not running for this business."}</div>}
          <ol className={s.steps}>
            <li>Open <b>WhatsApp</b> on your phone.</li>
            <li>Go to <b>Settings, Linked devices, Link a device</b>.</li>
            <li>Point the camera at the code.</li>
          </ol>
          <p className={s.text}>This link is not official. WhatsApp may ban the number.</p>
          {error && <p role="alert" className={ui.error}>{error}</p>}
          <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" disabled={connecting || state !== "ready"} onClick={() => void confirm()}>{connecting ? "Connecting…" : "I scanned it"}</button></div>
        </>
      )}
    </Sheet>
  );
}
