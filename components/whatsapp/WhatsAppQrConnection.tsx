"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  QrCode,
  Smartphone,
  RefreshCw,
  CheckCircle2,
  X,
  ChevronLeft,
  ShieldCheck,
  Sparkles,
  Loader2,
  AlertCircle,
} from "lucide-react";

interface WhatsAppQrConnectionProps {
  onSuccess: () => void;
  onBack: () => void;
  onCancel: () => void;
  onSwitchToMeta?: () => void;
}

export function WhatsAppQrConnection({
  onSuccess,
  onBack,
  onCancel,
  onSwitchToMeta,
}: WhatsAppQrConnectionProps) {
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [connectedUser, setConnectedUser] = useState<{ phone?: string; name?: string } | null>(null);
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);

  const fetchQrSession = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    try {
      const res = await fetch("/api/integrations/whatsapp/qr/session");
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Could not read QR session.");
      }

      if (data.connected) {
        setConnected(true);
        setConnectedUser(data.user || null);
        setTimeout(() => {
          onSuccess();
        }, 1500);
        return;
      }

      if (data.qrSvg) {
        setQrSvg(data.qrSvg);
        setTimeLeft(60);
        setError(null);
      }
    } catch (err: any) {
      if (isInitial) {
        setError(err?.message || "Failed to load live WhatsApp QR code.");
      }
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [onSuccess]);

  useEffect(() => {
    void fetchQrSession(true);

    // Active live polling every 3 seconds to catch scan & pairing automatically
    pollTimerRef.current = setInterval(() => {
      if (!connected) {
        void fetchQrSession(false);
      }
    }, 3000);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchQrSession, connected]);

  // Countdown timer for display
  useEffect(() => {
    if (loading || connected || timeLeft <= 0) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [loading, connected, timeLeft]);

  // Complete linking via /api/integrations/whatsapp/qr/connect
  const handleConfirmLink = async () => {
    if (connecting) return;
    setConnecting(true);
    setError(null);

    try {
      const res = await fetch("/api/integrations/whatsapp/qr/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sessionId || "baileys_live_session",
          phoneNumber: connectedUser?.phone || "Live WhatsApp Web Device",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to activate device linking.");
      }

      setConnected(true);
      setTimeout(() => {
        onSuccess();
      }, 1200);
    } catch (err: any) {
      setError(err?.message || "Could not activate WhatsApp.");
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1 text-xs text-white/60 hover:text-white transition"
        >
          <ChevronLeft size={14} />
          <span>Back</span>
        </button>
        <div className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
          <Sparkles size={11} />
          <span>Real WhatsApp Web • 0 Documents</span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-white transition"
        >
          <X size={18} />
        </button>
      </div>

      {/* Title */}
      <div>
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <QrCode className="text-[#25D366]" size={18} />
          Scan with WhatsApp on Your Phone
        </h3>
        <p className="text-xs text-white/60 mt-0.5">
          Authentic WhatsApp Web pairing. Connects in seconds without business licenses.
        </p>
      </div>

      {/* 3 Simple Instructions */}
      <div className="rounded-xl border border-white/[0.08] bg-[#14121a] p-3 text-xs text-white/80 space-y-1.5">
        <div className="flex items-start gap-2">
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[9px]">
            1
          </span>
          <span>Open <b>WhatsApp</b> on your phone</span>
        </div>
        <div className="flex items-start gap-2">
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[9px]">
            2
          </span>
          <span>Tap <b>Settings</b> (or 3 dots) → <b>Linked Devices</b> → <b>Link a Device</b></span>
        </div>
        <div className="flex items-start gap-2">
          <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[9px]">
            3
          </span>
          <span>Point your camera at the QR code below</span>
        </div>
      </div>

      {/* QR Code Container */}
      <div className="relative mx-auto flex max-w-[280px] flex-col items-center justify-center rounded-2xl border border-emerald-500/30 bg-[#0c0d12] p-5 shadow-xl shadow-emerald-950/40">
        {loading ? (
          <div className="flex h-56 w-56 flex-col items-center justify-center gap-2 text-center">
            <Loader2 size={32} className="animate-spin text-[#25D366]" />
            <span className="text-xs text-white/60">Connecting to WhatsApp Web socket...</span>
          </div>
        ) : connected ? (
          <div className="flex h-56 w-56 flex-col items-center justify-center gap-3 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
              <CheckCircle2 size={32} />
            </div>
            <div>
              <strong className="text-sm font-bold text-white">Device Linked Successfully!</strong>
              <p className="text-[11px] text-white/60 mt-1">
                {connectedUser?.phone ? `Number: ${connectedUser.phone}` : "J10 AI Receptionist is now live 24/7 on your WhatsApp."}
              </p>
            </div>
          </div>
        ) : !qrSvg ? (
          <div className="flex h-56 w-56 flex-col items-center justify-center gap-3 text-center">
            <AlertCircle size={32} className="text-amber-400" />
            <div>
              <strong className="text-xs font-semibold text-white">Starting WhatsApp Bridge</strong>
              <p className="text-[10px] text-white/50 mt-1">Generating live pairing token...</p>
            </div>
            <button
              type="button"
              onClick={() => void fetchQrSession(true)}
              className="flex items-center gap-1.5 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-bold text-black hover:bg-[#34e275] transition"
            >
              <RefreshCw size={12} />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <>
            {/* Rendered SVG QR code */}
            <div
              className="h-56 w-56 rounded-xl bg-white p-3 shadow-inner [&>svg]:h-full [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: qrSvg || "" }}
            />

            {/* Live Pairing Indicator */}
            <div className="mt-3 flex w-full items-center justify-between text-[11px] text-white/60">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-emerald-300 font-medium">Live WhatsApp Socket</span>
              </span>
              <button
                type="button"
                onClick={() => void fetchQrSession(true)}
                className="flex items-center gap-1 hover:text-white transition"
              >
                <RefreshCw size={11} />
                <span>Refresh</span>
              </button>
            </div>
          </>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Action Buttons */}
      {!connected && (
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => void handleConfirmLink()}
            disabled={loading || connecting || !qrSvg}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-3 text-xs font-bold text-black shadow-lg shadow-emerald-950/40 transition hover:bg-[#34e275] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {connecting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <ShieldCheck size={15} />
            )}
            <span>{connecting ? "Activating J10 Assistant..." : "I Scanned It — Activate WhatsApp"}</span>
          </button>

          {onSwitchToMeta && (
            <button
              type="button"
              onClick={onSwitchToMeta}
              className="w-full text-center text-[11px] text-white/45 hover:text-white/70 transition"
            >
              Have a verified Meta Business Account? Use Meta Cloud API instead
            </button>
          )}
        </div>
      )}
    </div>
  );
}
