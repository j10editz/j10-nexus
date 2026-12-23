import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ContactContent from "@/components/marketing/ContactContent";

export const metadata: Metadata = {
  title: "Contact Team | J10 NEXUS",
  description:
    "Contact J10 NEXUS about product, workspace, billing, capacity, or security questions.",
  alternates: { canonical: "/contact" },
};

interface ContactPageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function ContactPage(props: ContactPageProps) {
  const searchParams = props.searchParams ? await props.searchParams : undefined;
  const topic = typeof searchParams?.topic === "string" ? searchParams.topic : undefined;

  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />
      <ContactContent initialTopic={topic} />
      <Footer />
    </main>
  );
}
