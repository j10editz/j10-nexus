"use client";

import { useRef, useState } from "react";
import {
  Smartphone,
  Cloud,
  Plus,
  ChevronLeft,
  CheckCircle2,
  Sparkles,
  Hash,
  ChevronDown,
  ChevronUp,
  X,
  ShieldCheck,
  KeyRound,
  MessageSquare,
  QrCode,
} from "lucide-react";
import { WhatsAppEmbeddedSignup } from "@/components/whatsapp/WhatsAppEmbeddedSignup";
import { WhatsAppQrConnection } from "@/components/whatsapp/WhatsAppQrConnection";

type WhatsAppSetupStep =
  | "choose_type" // Screen 1: Choose connection method
  | "qr_flow" // Screen: QR code scan (Instant, 0 documents)
  | "choose_app" // Screen 2: Meta Coexistence vs API provider
  | "video_guide" // Screen 3: Meta setup walkthrough
  | "embedded_flow" // Meta popup execution
  | "api_flow" // 360dialog / Cloud API manual key entry
  | "provision_flow"; // Get dedicated number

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
  const [currentStep, setCurrentStep] = useState<WhatsAppSetupStep>("choose_type");
  const [selectedOwnNumberOption, setSelectedOwnNumberOption] = useState<"coexistence" | "api">("coexistence");
  const [showCoexistenceDetails, setShowCoexistenceDetails] = useState(false);
  const [showApiDetails, setShowApiDetails] = useState(false);
  const [reviewedGuide, setReviewedGuide] = useState(false);
  const [showStepByStepGuide, setShowStepByStepGuide] = useState(false);

  // 360dialog state
  const [apiProvider, setApiProvider] = useState<"meta_cloud" | "360dialog">("360dialog");
  const [mode, setMode] = useState<Dialog360Mode>("sandbox");
  const [apiKey, setApiKey] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<Dialog360Result | null>(null);
  const submissionInFlight = useRef(false);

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

  // SCREEN: Instant QR Code Flow (Recommended, 0 Documents)
  if (currentStep === "qr_flow") {
    return (
      <WhatsAppQrConnection
        onSuccess={() => {
          props.onMetaSuccess();
        }}
        onBack={() => setCurrentStep("choose_type")}
        onCancel={props.onCancel}
        onSwitchToMeta={() => setCurrentStep("choose_app")}
      />
    );
  }

  // SCREEN 1: Choose how to set up your number
  if (currentStep === "choose_type") {
    return (
      <div className="space-y-4">
        <div className="flex items-start justify-between border-b border-white/[0.08] pb-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Smartphone className="text-[#25D366]" size={18} />
              Connect WhatsApp
            </h3>
            <p className="text-xs text-white/60 mt-0.5">Choose how to connect your number</p>
          </div>
          <button
            type="button"
            onClick={props.onCancel}
            aria-label="Close"
            className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          {/* Option 1: Scan QR Code (Fastest & 0 Documents Required) */}
          <button
            type="button"
            onClick={() => setCurrentStep("qr_flow")}
            className="w-full text-left rounded-2xl border border-emerald-500/40 bg-[#14121a] p-4 transition-all hover:border-[#25D366] hover:bg-[#181d1c] group shadow-lg shadow-emerald-950/20"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-[#25D366] group-hover:scale-105 transition">
                <QrCode size={22} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-semibold text-white group-hover:text-emerald-400 transition">
                    Scan QR Code with Phone
                  </strong>
                  <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    Fastest • 0 Docs
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-white/55">
                  Open WhatsApp → Linked Devices → Scan. Connects in 10 seconds. No business license or tax documents needed.
                </p>
              </div>
            </div>
          </button>

          {/* Option 2: Meta Cloud API / Coexistence (For Registered Businesses) */}
          <button
            type="button"
            onClick={() => setCurrentStep("choose_app")}
            className="w-full text-left rounded-2xl border border-white/[0.08] bg-[#14121a] p-4 transition-all hover:border-white/20 hover:bg-[#191522] group"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-white/70 group-hover:border-[#25D366]/40 group-hover:text-[#25D366] transition">
                <Cloud size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-semibold text-white group-hover:text-white/90 transition">
                    Meta Cloud API &amp; 360dialog
                  </strong>
                  <span className="rounded bg-white/[0.08] border border-white/[0.1] px-2 py-0.5 text-[10px] font-semibold text-white/60">
                    Official API
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-white/55">
                  Official Meta Embedded Signup or 360dialog API for registered businesses.
                </p>
              </div>
            </div>
          </button>

          {/* Option 3: Get a dedicated number */}
          <button
            type="button"
            onClick={() => setCurrentStep("provision_flow")}
            className="w-full text-left rounded-2xl border border-white/[0.08] bg-[#14121a] p-4 transition-all hover:border-[#d7b35c]/50 hover:bg-[#191522] group"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-white/70 group-hover:border-[#d7b35c]/40 group-hover:text-[#d7b35c] transition">
                <Plus size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-semibold text-white group-hover:text-[#d7b35c] transition">
                    Get a dedicated number
                  </strong>
                  <span className="rounded bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-bold text-purple-300">
                    Add-on
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-white/55">
                  From $3/mo. Pick a country, we handle setup.
                </p>
              </div>
            </div>
          </button>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={props.onCancel}
            className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-white/60 hover:bg-white/[0.06] hover:text-white transition"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 2: Where is your number now?
  if (currentStep === "choose_app") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <button
            type="button"
            onClick={() => setCurrentStep("choose_type")}
            className="flex items-center gap-1 text-xs text-white/60 hover:text-white"
          >
            <ChevronLeft size={14} />
            <span>Back</span>
          </button>
          <span className="text-xs font-semibold text-white/50">Step 2 of 3</span>
          <button
            type="button"
            onClick={props.onCancel}
            aria-label="Close"
            className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Smartphone className="text-[#25D366]" size={18} />
            Connect WhatsApp
          </h3>
          <p className="text-xs text-white/60 mt-0.5">Where is your number now?</p>
        </div>

        <div className="space-y-3">
          {/* Choice A: I chat from the WhatsApp Business app (Coexistence) */}
          <div
            onClick={() => setSelectedOwnNumberOption("coexistence")}
            className={`cursor-pointer rounded-2xl border p-4 transition-all ${
              selectedOwnNumberOption === "coexistence"
                ? "border-[#25D366] bg-[#171b1e] shadow-lg shadow-emerald-950/30"
                : "border-white/[0.08] bg-[#14121a] hover:border-white/20"
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-white/80">
                <Smartphone size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <strong className="text-sm font-semibold text-white">
                    I chat from the WhatsApp Business app
                  </strong>
                  <span className="rounded-full bg-white/[0.08] border border-white/[0.1] px-2 py-0.5 text-[9px] font-semibold text-white/80">
                    Coexistence
                  </span>
                </div>
                <p className="mt-1 text-xs text-white/60 leading-relaxed">
                  Keep the app on your phone working exactly as it does. We connect alongside it, so nothing changes for you or your customers.
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowCoexistenceDetails(!showCoexistenceDetails);
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#25D366] hover:underline"
                >
                  <span>Learn more</span>
                  {showCoexistenceDetails ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                {showCoexistenceDetails && (
                  <div className="mt-2 rounded-xl bg-black/40 border border-white/[0.06] p-3 text-[11px] text-white/70 leading-relaxed space-y-1">
                    <p>• Your phone app continues receiving customer messages exactly as usual.</p>
                    <p>• J10 answers incoming leads automatically 24/7 with your AI Receptionist.</p>
                    <p>• You can jump into any live chat on your phone whenever you want.</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Choice B: It's with another provider or on the API */}
          <div
            onClick={() => setSelectedOwnNumberOption("api")}
            className={`cursor-pointer rounded-2xl border p-4 transition-all ${
              selectedOwnNumberOption === "api"
                ? "border-blue-500 bg-[#131622] shadow-lg shadow-blue-950/30"
                : "border-white/[0.08] bg-[#14121a] hover:border-white/20"
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-white/[0.04] text-white/80">
                <Cloud size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <strong className="text-sm font-semibold text-white">
                  It&apos;s with another provider or on the API
                </strong>
                <p className="mt-1 text-xs text-white/60 leading-relaxed">
                  Already on the WhatsApp Business API (Twilio, 360dialog, your own Meta setup...). We take over as the provider; your number and templates come with you.
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowApiDetails(!showApiDetails);
                  }}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-blue-400 hover:underline"
                >
                  <span>Learn more</span>
                  {showApiDetails ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
                {showApiDetails && (
                  <div className="mt-2 rounded-xl bg-black/40 border border-white/[0.06] p-3 text-[11px] text-white/70 leading-relaxed space-y-1">
                    <p>• Supports direct 360dialog API key encryption or official Meta WABA migration.</p>
                    <p>• Preserves verified business badge, pre-approved message templates, and display names.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Subtext */}
        <p className="text-[11px] text-white/50 leading-relaxed">
          Using the regular WhatsApp app? Switch the number to the free WhatsApp Business app first, then pick the first option.
        </p>

        {/* Next Button */}
        <div className="pt-2 flex items-center justify-between">
          <button
            type="button"
            onClick={props.onCancel}
            className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-white/60 hover:bg-white/[0.06] hover:text-white transition"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              if (selectedOwnNumberOption === "coexistence") {
                setCurrentStep("video_guide");
              } else {
                setCurrentStep("api_flow");
              }
            }}
            className="rounded-xl bg-[#25D366] px-6 py-2.5 text-xs font-bold text-black shadow-lg shadow-emerald-950/30 transition hover:bg-[#34e275]"
          >
            Next
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 3: 3-Step Meta Setup Guide (Authentic Walkthrough, NO Fake Video Player)
  if (currentStep === "video_guide") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <button
            type="button"
            onClick={() => setCurrentStep("choose_app")}
            className="flex items-center gap-1 text-xs text-white/60 hover:text-white"
          >
            <ChevronLeft size={14} />
            <span>Back</span>
          </button>
          <span className="text-xs font-semibold text-white/50">Step 3 of 3</span>
          <button
            type="button"
            onClick={props.onCancel}
            aria-label="Close"
            className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Smartphone className="text-[#25D366]" size={18} />
            Connect WhatsApp
          </h3>
          <p className="text-xs text-[#25D366] font-medium mt-0.5">3-Step Meta Onboarding Overview</p>
        </div>

        <p className="text-xs text-white/70 leading-relaxed">
          The next screen launches Meta&apos;s official Embedded Signup window. Here is exactly what to expect in the 3 steps:
        </p>

        {/* Authentic 3-Step Visual Breakdown */}
        <div className="space-y-2.5">
          {/* Step 1 */}
          <div className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-[#14121a] p-3 transition hover:border-white/15">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 border border-blue-500/30 text-blue-400 font-bold text-xs">
              1
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <strong className="text-xs font-semibold text-white">Log in with Facebook</strong>
                <span className="flex items-center gap-1 rounded bg-blue-500/10 px-1.5 py-0.5 text-[9px] font-medium text-blue-300">
                  <ShieldCheck size={10} /> Official Meta OAuth
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-white/55 leading-relaxed">
                Log into your business Meta/Facebook profile inside the official popup.
              </p>
            </div>
          </div>

          {/* Step 2 */}
          <div className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-[#14121a] p-3 transition hover:border-white/15">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[#25D366] font-bold text-xs">
              2
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <strong className="text-xs font-semibold text-white">Select Portfolio &amp; Number</strong>
                <span className="flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-300">
                  <Smartphone size={10} /> Coexistence
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-white/55 leading-relaxed">
                Choose your Meta Business Account and type your WhatsApp Business phone number.
              </p>
            </div>
          </div>

          {/* Step 3 */}
          <div className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-[#14121a] p-3 transition hover:border-white/15">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-400 font-bold text-xs">
              3
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <strong className="text-xs font-semibold text-white">Verify SMS Code &amp; Activate</strong>
                <span className="flex items-center gap-1 rounded bg-purple-500/10 px-1.5 py-0.5 text-[9px] font-medium text-purple-300">
                  <KeyRound size={10} /> 6-Digit SMS
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-white/55 leading-relaxed">
                Type the 6-digit SMS code sent to your phone. J10 connects instantly without disrupting your mobile app!
              </p>
            </div>
          </div>
        </div>

        {/* Checkbox Acknowledgment */}
        <label className="flex items-start gap-2.5 cursor-pointer rounded-xl border border-white/[0.08] bg-[#14121a] p-3 text-xs text-white/80 hover:bg-[#191522]">
          <input
            type="checkbox"
            checked={reviewedGuide}
            onChange={(e) => setReviewedGuide(e.target.checked)}
            className="mt-0.5 rounded border-white/20 bg-white/10 text-emerald-500 focus:ring-0"
          >
          </input>
          <span className="leading-snug">
            I understand how the Meta setup works and I&apos;m ready to connect my number.
          </span>
        </label>

        {/* Detailed checklist toggle */}
        {showStepByStepGuide && (
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/20 p-4 text-xs space-y-2.5">
            <h5 className="font-bold text-emerald-300">Detailed Requirements:</h5>
            <ul className="space-y-1.5 text-white/75">
              <li className="flex items-center gap-2">
                <CheckCircle2 size={13} className="text-emerald-400" />
                <span>Your WhatsApp Business phone must be powered on to receive SMS.</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={13} className="text-emerald-400" />
                <span>Your Facebook account should have Admin access to your Business Portfolio.</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={13} className="text-emerald-400" />
                <span>Coexistence keeps all personal &amp; business chats safe on your phone.</span>
              </li>
            </ul>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2 pt-2">
          <button
            type="button"
            onClick={() => setCurrentStep("embedded_flow")}
            className="w-full rounded-xl bg-[#25D366] py-3 text-xs font-bold text-black shadow-lg shadow-emerald-950/40 transition hover:bg-[#34e275]"
          >
            Continue to WhatsApp setup
          </button>

          <button
            type="button"
            onClick={() => setShowStepByStepGuide(!showStepByStepGuide)}
            className="w-full rounded-xl border border-white/[0.12] bg-white/[0.03] py-2.5 text-xs font-semibold text-white/80 transition hover:bg-white/[0.08] hover:text-white"
          >
            {showStepByStepGuide ? "Hide detailed requirements" : "Show detailed requirements"}
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 4: Meta Embedded Signup Execution
  if (currentStep === "embedded_flow") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <button
            type="button"
            onClick={() => setCurrentStep("video_guide")}
            className="flex items-center gap-1 text-xs text-white/60 hover:text-white"
          >
            <ChevronLeft size={14} />
            <span>Back</span>
          </button>
          <span className="text-xs font-semibold text-[#25D366]">Meta Cloud API</span>
          <button
            type="button"
            onClick={props.onCancel}
            aria-label="Close"
            className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        <WhatsAppEmbeddedSignup
          onSuccess={props.onMetaSuccess}
          onCancel={() => setCurrentStep("video_guide")}
        />
      </div>
    );
  }

  // SCREEN 5: API / 360dialog Custom Setup
  if (currentStep === "api_flow") {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
          <button
            type="button"
            onClick={() => setCurrentStep("choose_app")}
            className="flex items-center gap-1 text-xs text-white/60 hover:text-white"
          >
            <ChevronLeft size={14} />
            <span>Back</span>
          </button>
          <span className="text-xs font-semibold text-blue-400">API Provider Setup</span>
          <button
            type="button"
            onClick={props.onCancel}
            aria-label="Close"
            className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-white transition"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-xl bg-white/[0.04] p-1 text-xs">
          <button
            type="button"
            onClick={() => setApiProvider("meta_cloud")}
            className={`rounded-lg px-3 py-2 font-semibold transition ${
              apiProvider === "meta_cloud" ? "bg-[#25D366] text-black" : "text-white/60 hover:bg-white/[0.06]"
            }`}
          >
            Meta Cloud / Embedded Signup
          </button>
          <button
            type="button"
            onClick={() => setApiProvider("360dialog")}
            className={`rounded-lg px-3 py-2 font-semibold transition ${
              apiProvider === "360dialog" ? "bg-[#25D366] text-black" : "text-white/60 hover:bg-white/[0.06]"
            }`}
          >
            360dialog API
          </button>
        </div>

        {apiProvider === "meta_cloud" ? (
          <WhatsAppEmbeddedSignup
            onSuccess={props.onMetaSuccess}
            onCancel={() => setCurrentStep("choose_app")}
          />
        ) : (
          <div className="rounded-xl border border-white/[0.1] bg-black/20 p-4">
            <h4 className="text-sm font-semibold text-white">Connect 360dialog</h4>
            <p className="mt-1 text-xs leading-relaxed text-white/55">
              The API key is encrypted in J10&apos;s credential vault and cleared from the browser immediately.
            </p>

            {result ? (
              <div className="mt-4 space-y-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-3 text-xs">
                <p className="font-semibold text-emerald-200">Ready for test</p>
                <p className="text-white/75">Provider: {result.provider}</p>
                <p className="text-white/75">Mode: {result.mode === "sandbox" ? "Sandbox" : "Production"}</p>
                <p className="text-white/75">Connection status: connected</p>
                <p className="text-white/75">Credential state: configured ••••••••</p>
              </div>
            ) : (
              <>
                <label className="mt-4 block text-xs font-medium text-white/70" htmlFor="dialog360-mode">
                  Mode
                </label>
                <select
                  id="dialog360-mode"
                  value={mode}
                  onChange={(event) => setMode(event.target.value as Dialog360Mode)}
                  disabled={connecting}
                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#151821] px-3 py-2 text-sm text-white"
                >
                  <option value="sandbox">Sandbox</option>
                  <option value="production">Production</option>
                </select>

                <label className="mt-4 block text-xs font-medium text-white/70" htmlFor="dialog360-api-key">
                  360dialog API key
                </label>
                <input
                  id="dialog360-api-key"
                  type="password"
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={connecting}
                  className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#151821] px-3 py-2 text-sm text-white"
                  placeholder="Paste API key"
                />

                {message && <p role="alert" className="mt-3 text-xs text-rose-300">{message}</p>}

                <button
                  type="button"
                  onClick={() => void connect360Dialog()}
                  disabled={connecting || !apiKey.trim()}
                  className="mt-4 w-full rounded-lg bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-[#4ee687] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {connecting ? "Connecting…" : "Connect 360dialog"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  // SCREEN 6: Provision Flow
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#14121a] p-5 text-center space-y-4">
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3 text-left">
        <button
          type="button"
          onClick={() => setCurrentStep("choose_type")}
          className="flex items-center gap-1 text-xs text-white/60 hover:text-white"
        >
          <ChevronLeft size={14} />
          <span>Back</span>
        </button>
        <span className="text-xs font-semibold text-purple-400">Dedicated Number Add-on</span>
        <button
          type="button"
          onClick={props.onCancel}
          aria-label="Close"
          className="rounded-lg p-1 text-white/50 hover:bg-white/[0.08] hover:text-white transition"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-500/30 bg-purple-500/10 text-purple-300 mx-auto">
        <Sparkles size={22} />
      </div>
      <div>
        <h4 className="text-base font-bold text-white">Dedicated WhatsApp Numbers</h4>
        <p className="mt-1 text-xs text-white/60 max-w-sm mx-auto">
          We provide clean, dedicated business numbers for US, UK, EU, and 40+ countries directly inside your J10 workspace.
        </p>
      </div>
      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-xs text-white/70 text-left space-y-1.5">
        <div className="flex items-center gap-2"><CheckCircle2 size={13} className="text-emerald-400" /><span>Instant automated provisioning</span></div>
        <div className="flex items-center gap-2"><CheckCircle2 size={13} className="text-emerald-400" /><span>Included in Growth and Business plans</span></div>
        <div className="flex items-center gap-2"><CheckCircle2 size={13} className="text-emerald-400" /><span>No physical SIM or second device needed</span></div>
      </div>
      <button
        type="button"
        onClick={() => setCurrentStep("choose_app")}
        className="w-full rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 py-3 text-xs font-bold text-white shadow-lg transition hover:brightness-110"
      >
        Continue with Existing Number First
      </button>
    </div>
  );
}
