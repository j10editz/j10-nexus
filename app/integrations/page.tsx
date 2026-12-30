import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle } from "lucide-react";

import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";
import IntegrationBrandLogo from "@/components/integrations/IntegrationBrandLogo";

export const metadata: Metadata = {
  title: "Integrations | J10 NEXUS",
  description: "What J10 connects to today, what needs an approval first, and what comes next.",
  alternates: { canonical: "/integrations" },
};

/** Only what a business can really use belongs in the first group. */
const GROUPS: { title: string; note: string; items: { slug: string; name: string; detail: string }[] }[] = [
  {
    title: "Works today",
    note: "Included in your plan. Set up with you.",
    items: [
      { slug: "webchat", name: "Website chat, quote form and QR sign", detail: "Customers write to you from your website, a link in your bio or in your Instagram, Facebook and WhatsApp automatic reply, or a printed QR sign. J10 answers and books." },
      { slug: "telegram", name: "Telegram", detail: "J10 answers your customers there, and can alert you when you are needed." },
      { slug: "stripe", name: "Stripe deposits", detail: "Add your own payment link. J10 sends it when a booking is confirmed. The money goes straight to you." },
      { slug: "google", name: "Google review link", detail: "After a visit, J10 asks the customer for a review with your link." },
    ],
  },
  {
    title: "Needs an approval first",
    note: "Built. Another company must say yes before you can use it, and we can't promise the date.",
    items: [
      { slug: "twilio", name: "Text messages and missed-call text-back", detail: "Phone carriers must approve your number. It can take days or weeks." },
      { slug: "googlecalendar", name: "Google Calendar", detail: "Bookings go to your calendar, and busy times are not offered. Google must review the connection." },
      { slug: "whatsapp", name: "WhatsApp Business", detail: "Meta must approve the connection to your number." },
    ],
  },
  {
    title: "Coming later",
    note: "Not available yet.",
    items: [
      { slug: "messenger", name: "Messenger", detail: "Answer messages to your Facebook page." },
      { slug: "instagram", name: "Instagram", detail: "Answer your direct messages." },
      { slug: "google", name: "Google Business Profile", detail: "See and answer your Google reviews inside J10." },
      { slug: "microsoftoutlook", name: "Outlook Calendar", detail: "The same as Google Calendar, for Microsoft." },
      { slug: "square", name: "Square", detail: "For businesses that take payments with Square." },
    ],
  },
];

export default function IntegrationsPage() {
  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />
      <div className="mx-auto max-w-[1080px] px-5 pb-28 pt-16 sm:pt-24">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">What J10 connects to</h1>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#b8afc7]">Keep your number and your pages. Here is what works today, and what does not yet.</p>

        {GROUPS.map((group) => (
          <section key={group.title} className="mt-14">
            <h2 className="text-2xl font-semibold tracking-tight">{group.title}</h2>
            <p className="mt-1.5 text-[15px] text-[#a9a1b8]">{group.note}</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {group.items.map((item) => (
                <li key={item.name} className="flex gap-4 rounded-2xl border border-white/10 bg-[#0d0a16] p-5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center">
                    {item.slug === "webchat" ? <MessageCircle size={26} aria-hidden="true" /> : <IntegrationBrandLogo slug={item.slug} name={item.name} className="h-7 w-7 object-contain" />}
                  </span>
                  <div>
                    <h3 className="font-semibold">{item.name}</h3>
                    <p className="mt-1 text-[15px] leading-relaxed text-[#b8afc7]">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <p className="mt-14 text-[15px] text-[#b8afc7]">Need something that is not here? <Link href="/contact" className="text-[#e9c573] underline underline-offset-4 hover:text-[#ffe9ad]">Ask us</Link>. We will tell you honestly if we can do it.</p>
      </div>
      <Footer />
    </main>
  );
}
