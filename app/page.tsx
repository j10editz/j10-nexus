import { redirect } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import LaunchHome from "@/components/marketing/RoyalHero";

import J10AtWork from "@/components/marketing/J10AtWork";
import MissedMoney from "@/components/marketing/MissedMoney";
import RoyalMarketingSections from "@/components/marketing/RoyalMarketingSections";

interface HomePageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function Home(props: HomePageProps) {
  const searchParams = props.searchParams ? await props.searchParams : undefined;
  const code = typeof searchParams?.code === "string" ? searchParams.code : undefined;
  if (code) {
    const error = typeof searchParams?.error === "string" ? searchParams.error : undefined;
    const errorParam = error ? `&error=${encodeURIComponent(error)}` : "";
    redirect(`/auth/callback?code=${encodeURIComponent(code)}${errorParam}`);
  }

  return (
    <main className="min-h-screen bg-[#03030a] text-white">
      <Navbar />
      <LaunchHome />
      <J10AtWork />
      <MissedMoney />
      <RoyalMarketingSections />
      <Footer />
    </main>
  );
}
