import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Enterprise SaaS privacy policy, tenant data boundaries, and data processing practices.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />

      <section className="mx-auto max-w-4xl px-5 py-16 sm:py-24 lg:px-8">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-[#efc76b]">
            Data Protection &amp; Trust
          </p>
          <h1 className="mt-3 text-3xl font-extrabold text-white tracking-tight sm:text-5xl">
            Privacy <span className="text-[#ad71ff]">Policy</span>
          </h1>
          <p className="mt-3 text-xs text-[#9c94aa]">Last updated: September 14, 2026</p>
        </div>

        <div className="mt-10 space-y-6 text-sm leading-relaxed text-[#ded8e7]">
          <section className="rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7">
            <h2 className="text-base font-bold text-white mb-2">1. Multi-Tenant Architectural Isolation</h2>
            <p className="text-xs text-[#8d96a8] leading-6">
              J10 NEXUS is an enterprise multi-tenant platform. All business records, customer conversation threads, CRM contacts, workforce automations, and payment ledgers are strictly partitioned using PostgreSQL Row Level Security (RLS) bound to cryptographic workspace identifiers. Data from one tenant is strictly inaccessible to users belonging to other workspaces.
            </p>
          </section>

          <section className="rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7">
            <h2 className="text-base font-bold text-white mb-2">2. Data Ingestion &amp; Processing Boundaries</h2>
            <p className="text-xs text-[#8d96a8] leading-6">
              We process customer communications, contact records, integration credentials, and business documents solely to provide autonomous operations and AI assistance on behalf of your workspace. We do not sell your personal data. Messages and inquiries submitted through communication channels are processed by our configured AI subprocessor (Google Gemini) to deliver automated conversational assistance and receptionist workflows.
            </p>
          </section>

          <section className="rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7">
            <h2 className="text-base font-bold text-white mb-2">3. Subprocessors &amp; AI Model Routing</h2>
            <p className="text-xs text-[#8d96a8] leading-6 mb-3">
              To operate our 24/7 AI Receptionist and omnichannel workflows, J10 NEXUS transmits necessary data to vetted enterprise subprocessors over encrypted TLS 1.3 connections:
            </p>
            <ul className="list-disc list-inside text-xs text-[#8d96a8] space-y-2 mb-3">
              <li><strong className="text-white">Google Cloud / Google Gemini:</strong> AI language model provider utilized for real-time customer query interpretation, appointment scheduling intake, and assistant replies.</li>
              <li><strong className="text-white">Telegram Bot API &amp; Meta WhatsApp:</strong> Message transport networks used to receive inbound customer inquiries and deliver assistant responses.</li>
              <li><strong className="text-white">Supabase / AWS:</strong> Encrypted database infrastructure with PostgreSQL Row Level Security for tenant data persistence.</li>
              <li><strong className="text-white">Stripe:</strong> Payment processing and invoice generation.</li>
            </ul>
            <p className="text-xs text-[#8d96a8] leading-6">
              Sensitive PII—including customer phone numbers, email addresses, and payment card details—is automatically redacted or excluded before prompt transmission to AI providers.
            </p>
          </section>

          <section className="rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7">
            <h2 className="text-base font-bold text-white mb-2">4. AI Tier Policy &amp; Training Boundaries</h2>
            <p className="text-xs text-[#8d96a8] leading-6">
              Free Gemini API tiers are permitted strictly for internal J10 system testing and non-sensitive demonstrations. All paid client production conversations require and utilize paid API tiers, because Google terms specify that free-tier API inputs may be reviewed by human reviewers and used to improve Google products. Paid enterprise tiers ensure your customer conversations are not used to train upstream AI models.
            </p>
          </section>

          <section className="rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7">
            <h2 className="text-base font-bold text-white mb-2">5. Data Retention &amp; Deletion Rights</h2>
            <p className="text-xs text-[#8d96a8] leading-6">
              Workspace Owners retain full authority to export, archive, or delete their tenant records. Customers interacting with our bots can request immediate human assistance with <code className="text-[#efc76b]">/human</code> or complete deletion of their conversation history at any time.
            </p>
          </section>

          <div className="rounded-[21px] border border-[#efc76b]/25 bg-[#0e0b1a]/80 p-4 text-xs text-[#aaa4ba]">
            Questions about privacy, subprocessors, or account data can be sent to{" "}
            <a className="font-semibold text-[#efc76b] hover:underline" href="mailto:contact@j10-nexus.com">
              contact@j10-nexus.com
            </a>
            . This page describes current product practices and is not a guarantee of service availability.
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
