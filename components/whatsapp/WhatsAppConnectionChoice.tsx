"use client";

import { useRef, useState } from "react";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import s from "@/app/dashboard/connections/connections.module.css";
import { WhatsAppEmbeddedSignup } from "@/components/whatsapp/WhatsAppEmbeddedSignup";
import { WhatsAppQrConnection } from "@/components/whatsapp/WhatsAppQrConnection";

type Dialog360Mode = "sandbox" | "production";

interface Dialog360Result {
  provider: "360dialog";
  mode: Dialog360Mode;
  status: "connected";
  credentialState: "configured";
  readyForTest: true;
}

export function WhatsAppConnectionChoice(props: {
  onMetaSuccess: () => void;
  onDialog360Connected: () => void;
  onCancel: () => void;
}) {
  const [step, setStep] = useState<"choose" | "meta" | "360dialog" | "qr">("choose");
  const [mode, setMode] = useState<Dialog360Mode>("production");
  const [apiKey, setApiKey] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<Dialog360Result | null>(null);
  const submissionInFlight = useRef(false);
  const back = () => setStep("choose");

  async function connect360Dialog() {
    if (submissionInFlight.current || !apiKey.trim()) return;

    submissionInFlight.current = true;
    setConnecting(true);
    setMessage(null);
    const submittedApiKey = apiKey;
    setApiKey("");

    try {
      const response = await fetch("/api/integrations/whatsapp/360dialog/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, apiKey: submittedApiKey }),
      });
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: string;
        connection?: Dialog360Result;
      } | null;

      if (!response.ok || !payload?.success || !payload.connection) {
        setMessage(payload?.error || "360dialog could not be connected.");
        return;
      }

      setResult(payload.connection);
      props.onDialog360Connected();
    } catch {
      setMessage("360dialog could not be connected.");
    } finally {
      setApiKey("");
      setConnecting(false);
      submissionInFlight.current = false;
    }
  }

  if (step === "qr") return <WhatsAppQrConnection onSuccess={props.onMetaSuccess} onBack={back} onCancel={props.onCancel} />;

  if (step === "meta") {
    return (
      <Sheet title="WhatsApp Business" note="Meta opens its own window for this." onClose={props.onCancel} onBack={back}>
        <ol className={s.steps}>
          <li>Log in with the <b>Facebook account</b> that manages your business.</li>
          <li>Choose your business and your <b>WhatsApp Business number</b>.</li>
          <li>Type the <b>code</b> WhatsApp sends to your phone.</li>
        </ol>
        <p className={s.text}>You keep using the WhatsApp Business app. On regular WhatsApp? Move the number to the free WhatsApp Business app first.</p>
        <WhatsAppEmbeddedSignup onSuccess={props.onMetaSuccess} onCancel={back} />
      </Sheet>
    );
  }

  if (step === "360dialog") {
    return (
      <Sheet title="360dialog" note="For numbers already on the WhatsApp API." onClose={props.onCancel} onBack={back}>
        {result ? (
          <>
            <p className={ui.good}>{result.mode === "sandbox" ? "Sandbox connected. Ready for test." : "Connected. Ready for test."} Send a message to your number to try it.</p>
            <div className={ui.sheetFoot}><button type="button" className="j10-gold-button" onClick={props.onCancel}>Done</button></div>
          </>
        ) : (
          <form onSubmit={(event) => { event.preventDefault(); void connect360Dialog(); }}>
            <label className={`${ui.field} ${s.field}`}>
              Account
              <select value={mode} onChange={(event) => setMode(event.target.value as Dialog360Mode)} disabled={connecting}>
                <option value="production">Production</option>
                <option value="sandbox">Sandbox (testing)</option>
              </select>
            </label>
            <label className={`${ui.field} ${s.field}`}>
              360dialog API key
              <input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} autoComplete="off" spellCheck={false} disabled={connecting} />
            </label>
            {message && <p role="alert" className={ui.error}>{message}</p>}
            <div className={ui.sheetFoot}><button type="submit" className="j10-gold-button" disabled={connecting || !apiKey.trim()}>{connecting ? "Connecting…" : "Connect"}</button></div>
          </form>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet title="WhatsApp" note="Where is your number now?" onClose={props.onCancel}>
      <div className={s.choices}>
        <button type="button" onClick={() => setStep("meta")}><strong>In the WhatsApp Business app</strong><span>Connect through Meta. You keep using the app.</span></button>
        <button type="button" onClick={() => setStep("360dialog")}><strong>With 360dialog</strong><span>Connect with your API key.</span></button>
        <button type="button" onClick={() => setStep("qr")}><strong>Just testing</strong><span>Scan a code. Not official: WhatsApp may ban the number.</span></button>
      </div>
    </Sheet>
  );
}
