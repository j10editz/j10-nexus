import type { Metadata } from "next";
import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";
import Pricing from "@/components/Pricing";

export const metadata: Metadata = {
  title: "Pricing | J10 NEXUS",
  description:
    "One plan for plumbers and HVAC companies. First 5 clients: $199 setup and $99 a month. After that: $299 and $149.",
  alternates: { canonical: "/pricing" },
};

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />

      <section className="relative overflow-hidden pt-16 pb-24 sm:pt-24 sm:pb-32">
        <div className="pointer-events-none absolute left-1/2 top-0 h-96 w-[55rem] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(105,42,221,0.22),transparent_70%)] blur-3xl" />
        <div className="pointer-events-none absolute right-[10%] top-[28%] h-80 w-80 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(239,199,107,0.1),transparent_65%)] blur-3xl" />

        <Pricing />
      </section>

      <Footer />
    </main>
  );
}
