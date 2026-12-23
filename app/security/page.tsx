import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Security Architecture | J10 NEXUS",
  description: "An overview of current J10 NEXUS tenant boundaries and operational controls.",
  alternates: { canonical: "/security" },
};

const controls = [
  {
    code: "01",
    title: "Multi-Tenant Isolation",
    description:
      "Every workspace operates inside strict database row-level security (RLS) policies and workspace-isolated composite foreign keys.",
  },
  {
    code: "02",
    title: "Governed AI Agent Execution",
    description:
      "Agent permissions, spend budgets, execution approval gates, and step-by-step traces are enforced strictly within tenant boundaries.",
  },
  {
    code: "03",
    title: "Protected Server-Side Credentials",
    description:
      "Provider secrets, WhatsApp Cloud API keys, and webhook signing secrets are stored server-side and never exposed to client browsers.",
  },
  {
    code: "04",
    title: "RBAC & Action Approvals",
    description:
      "Workspace roles (Owner, Admin, Manager, Agent, Viewer) dictate access rights, preventing unauthorized actions across team members.",
  },
] as const;

export default function SecurityPage() {
  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />

      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute left-1/2 top-0 h-96 w-[55rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(105,42,221,0.22),transparent_70%)] blur-3xl" />
        <div className="pointer-events-none absolute right-[8%] top-[24%] h-80 w-80 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(239,199,107,0.1),transparent_65%)] blur-3xl" />

        <div className="relative mx-auto max-w-[1280px] px-5 py-16 sm:py-24 lg:px-8">
          {/* Header Grid */}
          <div className="grid gap-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-[#efc76b]">
                Trust &amp; Governance Architecture
              </p>

              <h1 className="mt-4 text-4xl font-extrabold tracking-[-0.04em] text-white sm:text-6xl">
                Trust is part of the{" "}
                <span className="text-[#ad71ff]">operating system.</span>
              </h1>

              <p className="mt-6 text-base leading-7 text-[#aaa4ba] sm:text-lg">
                J10 NEXUS is architected around robust tenant isolation, governed operational paths, granular permissions, approvals, and protected server-side credentials.
              </p>

              <p className="mt-4 text-xs text-[#9c94aa]">
                Current product security overview · Updated 2026
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/login?intent=signup&plan=growth&trial=1"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#a676ff] bg-[linear-gradient(115deg,#4111bb,#7d41f6)] px-5 py-3 text-xs font-bold text-white shadow-[0_0_25px_rgba(100,49,187,0.3)] transition hover:brightness-110"
                >
                  Start Free 72-Hour Trial <ArrowRight size={15} />
                </Link>
                <Link
                  href="/contact?topic=security"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#efc76b]/45 bg-[#121027]/80 px-5 py-3 text-xs font-bold text-white transition hover:border-[#efc76b]/80 hover:bg-[#1a1533]"
                >
                  Contact Security Team <ArrowRight size={15} />
                </Link>
              </div>
            </div>

            {/* Trust Boundaries Panel */}
            <div className="relative overflow-hidden rounded-[26px] border border-[#a76dff]/35 bg-[radial-gradient(circle_at_15%_20%,rgba(95,38,204,0.24),transparent_40%),rgba(14,11,26,0.85)] p-6 sm:p-8 shadow-[0_24px_80px_rgba(24,7,69,0.35)]">
              <div className="relative">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#efc76b]">
                  J10 Tenant Security Boundaries
                </p>

                <div className="mt-6 space-y-4">
                  {[
                    {
                      name: "Inbound Customer Channels",
                      detail: "Workspace-scoped webhooks & cryptographic signature validation",
                    },
                    {
                      name: "J10 Intelligence Core",
                      detail: "Role-based authorization & budget-capped execution traces",
                    },
                    {
                      name: "Revenue & Ledger Operations",
                      detail: "Atomic quota reservations & workspace-isolated idempotency",
                    },
                  ].map((boundary, index) => (
                    <div key={boundary.name} className="flex items-start gap-4">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#a676ff]/60 bg-[linear-gradient(115deg,#4111bb,#7d41f6)] text-xs font-bold text-white shadow-[0_0_18px_rgba(100,49,187,0.35)]">
                        0{index + 1}
                      </span>
                      <div className="flex-1 border-b border-white/[0.08] pb-4 last:border-b-0 last:pb-0">
                        <p className="text-sm font-bold text-white">{boundary.name}</p>
                        <p className="mt-0.5 text-xs text-[#9c94aa]">{boundary.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Controls Grid */}
          <div className="mt-16 grid gap-5 sm:grid-cols-2">
            {controls.map((control) => (
              <article
                key={control.title}
                className="rounded-[21px] border border-[#8a65c6]/25 border-t-[#efc76b]/40 bg-[#0e0b1a]/75 p-6 transition-all duration-200 hover:-translate-y-1 hover:border-[#b27aff]/60 hover:bg-[#190f2d]/85"
              >
                <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#efc76b]">
                  Control {control.code}
                </p>
                <h2 className="mt-3 text-base font-bold text-white">{control.title}</h2>
                <p className="mt-2 text-xs leading-6 text-[#9c94aa]">{control.description}</p>
              </article>
            ))}
          </div>

          {/* Responsible Disclosure */}
          <section
            id="disclosure"
            className="mt-10 rounded-[21px] border border-[#efc76b]/25 bg-[#0e0b1a]/80 p-6 sm:p-8"
          >
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#efc76b]">
                  Vulnerability Reporting
                </p>
                <h2 className="mt-2 text-base font-bold text-white">Responsible Disclosure Policy</h2>
                <p className="mt-2 max-w-2xl text-xs leading-6 text-[#aaa4ba]">
                  If you believe you have identified a security vulnerability or trust issue, please email our engineering team directly at{" "}
                  <a
                    href="mailto:contact@j10-nexus.com?subject=Security%20Vulnerability%20Report"
                    className="font-semibold text-[#efc76b] hover:underline"
                  >
                    contact@j10-nexus.com
                  </a>
                  . Please include concise reproduction steps. This page outlines our current product safeguards; it is not a compliance or third-party certification claim.
                </p>
              </div>
              <Link
                href="/contact?topic=security"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#a676ff] bg-[linear-gradient(115deg,#4111bb,#7d41f6)] px-5 py-3 text-xs font-bold text-white shadow-[0_0_25px_rgba(100,49,187,0.3)] transition hover:brightness-110"
              >
                Report Issue <ArrowRight size={14} />
              </Link>
            </div>
          </section>
        </div>
      </section>

      <Footer />
    </main>
  );
}
