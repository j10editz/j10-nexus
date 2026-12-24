import type { ReactNode } from "react";
import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";
import { LEGAL_UPDATED } from "@/lib/legal";

export interface LegalSection {
  title: string;
  body: ReactNode;
}

export default function LegalPage({
  eyebrow,
  title,
  accent,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  accent: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />
      <section className="mx-auto max-w-4xl px-5 py-16 sm:py-24 lg:px-8">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-[#efc76b]">{eyebrow}</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
          {title} <span className="text-[#ad71ff]">{accent}</span>
        </h1>
        <p className="mt-3 text-xs text-[#9c94aa]">Last updated: {LEGAL_UPDATED}</p>
        <div className="mt-6 text-sm leading-6 text-[#ded8e7]">{intro}</div>
        <div className="mt-10 space-y-6">
          {sections.map((section, index) => (
            <section key={section.title} className="rounded-[21px] border border-[#8a65c6]/25 bg-[#0e0b1a]/80 p-6 sm:p-7">
              <h2 className="mb-2 text-base font-bold text-white">{index + 1}. {section.title}</h2>
              <div className="space-y-3 text-sm leading-6 text-[#aaa4ba] [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-white">
                {section.body}
              </div>
            </section>
          ))}
        </div>
      </section>
      <Footer />
    </main>
  );
}
