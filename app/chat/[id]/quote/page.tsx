import type { Metadata } from "next";
import { createAdminSupabaseClient } from "@/lib/auth";
import { openChat } from "@/lib/web-chat/service";
import s from "../chat.module.css";
import QuoteForm from "./QuoteForm";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: { absolute: "Request a quote" }, robots: { index: false, follow: false } };

export default async function QuotePage({ params }: Props) {
  const chat = await openChat(createAdminSupabaseClient(), (await params).id);
  if (!chat) {
    return <main className={s.closed}><h1>This form is closed</h1><p>Please contact the business another way.</p></main>;
  }
  return <QuoteForm id={chat.id} business={chat.business} services={chat.services} privacyUrl={chat.privacyUrl} />;
}
