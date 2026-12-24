"use client";

import { useState } from "react";
import { X } from "lucide-react";

const FIELDS = [
  { key: "accountSid", label: "Account SID", placeholder: "AC...", type: "text" },
  { key: "authToken", label: "Auth Token", placeholder: "", type: "password" },
  { key: "phoneNumber", label: "Twilio number", placeholder: "+15551234567", type: "tel" },
] as const;

export default function TwilioConnectModal({
  onClose,
  onConnected,
}: {
  onClose: () => void;
  onConnected: () => void;
}) {
  const [values, setValues] = useState({ accountSid: "", authToken: "", phoneNumber: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [urls, setUrls] = useState<{ sms: string; voice: string } | null>(null);

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/integrations/twilio/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!data.success) throw new Error(data.error);
      setUrls({ sms: data.webhookUrl, voice: data.voiceWebhookUrl });
      onConnected();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Twilio could not be connected.");
    } finally {
      setValues((current) => ({ ...current, authToken: "" }));
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div role="dialog" aria-modal="true" aria-label="Connect Twilio" className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0A0B10] p-6 text-sm text-white">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">Connect Twilio</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-white/60 hover:text-white">
            <X size={18} />
          </button>
        </div>

        {urls ? (
          <div className="mt-4 space-y-3">
            <p>Number verified and saved. Now open the number in Twilio and paste these two links:</p>
            <p className="text-xs text-white/70">1. Under “A message comes in”, to answer texts:</p>
            <code className="block break-all rounded-lg border border-white/10 bg-black/50 p-3 text-xs">{urls.sms}</code>
            <p className="text-xs text-white/70">2. Under “A call comes in”, to text back missed calls:</p>
            <code className="block break-all rounded-lg border border-white/10 bg-black/50 p-3 text-xs">{urls.voice}</code>
            <p className="text-xs text-white/70">
              3. Ask your phone company to forward <strong className="text-white">unanswered calls only</strong> from your business line to {values.phoneNumber}.
              Every call that reaches the Twilio number is treated as missed. US numbers must also be registered with Twilio before texts are delivered.
            </p>
          </div>
        ) : (
          <form onSubmit={connect} className="mt-4 space-y-4">
            {FIELDS.map((field) => (
              <label key={field.key} className="block text-xs text-white/70">
                {field.label}
                <input
                  required
                  autoComplete="off"
                  type={field.type}
                  placeholder={field.placeholder}
                  value={values[field.key]}
                  onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2.5 text-sm text-white focus:border-[#d7b35c] focus:outline-none"
                />
              </label>
            ))}
            {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
            <button type="submit" disabled={saving} className="w-full rounded-lg bg-[#d7b35c] py-2.5 text-sm font-bold text-[#160f05] disabled:opacity-50">
              {saving ? "Checking with Twilio..." : "Connect"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
