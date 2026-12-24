"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, Copy, Send } from "lucide-react";
import MascotPortal from "./MascotPortal";
import SupportContact from "@/components/legal/SupportContact";
import { FOUNDER_LINKEDIN, SUPPORT_EMAIL } from "@/lib/legal";

const contactHref = (subject: string) =>
  SUPPORT_EMAIL ? `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}` : FOUNDER_LINKEDIN;

const TOPICS = [
  { id: "support", label: "Workspace & Setup" },
  { id: "enterprise", label: "Enterprise & Scale" },
  { id: "billing", label: "Billing & Trials" },
  { id: "security", label: "Security Disclosure" },
] as const;

type TopicId = (typeof TOPICS)[number]["id"];

export default function ContactContent({ initialTopic }: { initialTopic?: string }) {
  const validInitialTopic: TopicId = TOPICS.some((t) => t.id === initialTopic)
    ? (initialTopic as TopicId)
    : "support";

  const [copied, setCopied] = useState(false);
  const [topic, setTopic] = useState<TopicId>(validInitialTopic);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.location.href = `mailto:${SUPPORT_EMAIL}`;
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) return;

    const selectedLabel = TOPICS.find((t) => t.id === topic)?.label ?? "General Inquiry";
    const subject = encodeURIComponent(`J10 NEXUS — ${selectedLabel} (${name.trim()})`);
    const body = encodeURIComponent(
      `Name: ${name.trim()}\nEmail: ${email.trim()}\nTopic: ${selectedLabel}\n\n${message.trim()}`
    );

    setSubmitted(true);
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
  }

  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-1/2 top-0 h-96 w-[55rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(105,42,221,0.22),transparent_70%)] blur-3xl" />
      <div className="pointer-events-none absolute right-[10%] top-[30%] h-80 w-80 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(239,199,107,0.1),transparent_65%)] blur-3xl" />

      <div className="relative mx-auto max-w-[1120px] px-5 py-14 sm:py-20 lg:px-8">
        {/* Hero with Dancing Mascot */}
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_240px]">
          <div className="text-center lg:text-left">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-[#efc76b]">
              Contact J10 NEXUS
            </p>
            <h1 className="mt-3 text-4xl font-extrabold tracking-[-0.04em] text-white sm:text-6xl">
              Talk with <span className="text-[#ad71ff]">J10.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-[#aaa4ba] lg:mx-0">
              For product questions, workspace setup, billing support, enterprise capacity, or security disclosures, reach our team directly below.
            </p>
          </div>

          <MascotPortal className="mx-auto !w-48 sm:!w-56" priority />
        </div>

        {/* Direct Contact Cards */}
        <div className="mt-12 grid gap-6 sm:grid-cols-2">
          {/* Support & Workspace Setup */}
          <div className="flex flex-col justify-between rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7 transition hover:border-[#b27aff]/55">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#efc76b]">
                01 · Direct Support
              </p>
              <h2 className="mt-3 text-lg font-bold text-white">Support &amp; Workspace Setup</h2>
              <p className="mt-2 text-xs leading-6 text-[#9c94aa]">
                Need help with channel connections, WhatsApp Cloud setup, or workspace configuration? Contact us directly.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <a
                href={contactHref("J10 NEXUS workspace support")}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#a676ff] bg-[linear-gradient(115deg,#4111bb,#7d41f6)] px-4 py-3 text-xs font-bold text-white shadow-[0_0_25px_rgba(100,49,187,0.3)] transition hover:brightness-110"
              >
                {SUPPORT_EMAIL || "Message the founder on LinkedIn"} <ArrowUpRight size={14} />
              </a>
              {SUPPORT_EMAIL && <button
                type="button"
                onClick={handleCopyEmail}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#efc76b]/45 bg-[#121027]/80 px-4 py-3 text-xs font-bold text-[#efc76b] transition hover:bg-[#efc76b]/10"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </button>}
            </div>
          </div>

          {/* High-Volume & Scale Plans */}
          <div className="flex flex-col justify-between rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7 transition hover:border-[#b27aff]/55">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#efc76b]">
                02 · Enterprise Capacity
              </p>
              <h2 className="mt-3 text-lg font-bold text-white">High-Volume &amp; Scale Plans</h2>
              <p className="mt-2 text-xs leading-6 text-[#9c94aa]">
                Operating high message volume across multiple locations, franchises, or agencies? Speak with us about custom capacity and SLAs.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <a
                href={contactHref("J10 scale capacity inquiry")}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#a676ff] bg-[linear-gradient(115deg,#4111bb,#7d41f6)] px-4 py-3 text-xs font-bold text-white shadow-[0_0_25px_rgba(100,49,187,0.3)] transition hover:brightness-110"
              >
                Request Scale Capacity <ArrowUpRight size={14} />
              </a>
              <Link
                href="/pricing"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#efc76b]/45 bg-[#121027]/80 px-4 py-3 text-xs font-bold text-white transition hover:border-[#efc76b]/80 hover:bg-[#1a1533]"
              >
                View Pricing <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>

        {/* Interactive Message Composer */}
        {SUPPORT_EMAIL && <form
          onSubmit={handleSubmit}
          className="mt-8 rounded-[24px] border border-[#a76dff]/30 bg-[#0e0b1a]/85 p-6 sm:p-8 shadow-[0_24px_80px_rgba(24,7,69,0.3)]"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#efc76b]">
                Direct Inquiry
              </p>
              <h2 className="mt-1 text-xl font-bold text-white">Send us a message</h2>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Inquiry topic">
              {TOPICS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTopic(t.id)}
                  className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    topic === t.id
                      ? "border border-[#aa7aff] bg-[#5922e8] text-white shadow-[0_0_16px_rgba(114,62,229,0.4)]"
                      : "border border-white/15 bg-[#121027] text-[#aaa4ba] hover:text-white"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-name" className="block text-xs font-semibold text-[#ded8e7]">
                Your Name
              </label>
              <input
                id="contact-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jane Doe"
                className="mt-2 w-full rounded-xl border border-[#8a65c6]/30 bg-[#070611] px-4 py-3 text-sm text-white placeholder-[#6b647d] outline-none transition focus:border-[#ad71ff]"
              />
            </div>
            <div>
              <label htmlFor="contact-email" className="block text-xs font-semibold text-[#ded8e7]">
                Work Email
              </label>
              <input
                id="contact-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="mt-2 w-full rounded-xl border border-[#8a65c6]/30 bg-[#070611] px-4 py-3 text-sm text-white placeholder-[#6b647d] outline-none transition focus:border-[#ad71ff]"
              />
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="contact-message" className="block text-xs font-semibold text-[#ded8e7]">
              How can we help?
            </label>
            <textarea
              id="contact-message"
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Tell us about your business, channels, or question..."
              className="mt-2 w-full rounded-xl border border-[#8a65c6]/30 bg-[#070611] px-4 py-3 text-sm text-white placeholder-[#6b647d] outline-none transition focus:border-[#ad71ff]"
            />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            {submitted ? (
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#efc76b]">
                <Check size={15} />
                Your email draft has been opened to {SUPPORT_EMAIL}.
              </p>
            ) : (
              <p className="text-xs text-[#9c94aa]">
                Opens a pre-filled email directly to{" "}
                <span className="text-white">{SUPPORT_EMAIL}</span>.
              </p>
            )}
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#a676ff] bg-[linear-gradient(115deg,#4111bb,#7d41f6)] px-6 py-3 text-xs font-bold text-white shadow-[0_0_25px_rgba(100,49,187,0.3)] transition hover:brightness-110"
            >
              Send Message <Send size={14} />
            </button>
          </div>
        </form>}

        {/* Security & Trust Notice */}
        <div className="mt-8 rounded-[21px] border border-[#efc76b]/25 bg-[#0e0b1a]/80 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs leading-6 text-[#aaa4ba]">
              <strong className="text-white">Security Disclosures:</strong> If you are reporting a security issue or vulnerability, please review our{" "}
              <Link href="/security" className="font-semibold text-[#efc76b] hover:underline">
                security architecture overview
              </Link>{" "}
              and send concise reproduction steps to <SupportContact subject="Security vulnerability report" />.
            </div>
            <Link
              href="/security#disclosure"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#efc76b]/45 bg-[#121027]/80 px-4 py-2.5 text-xs font-bold text-white transition hover:border-[#efc76b]/80"
            >
              Security Policy <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
