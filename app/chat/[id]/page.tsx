import { cache } from "react";
import type { Metadata } from "next";
import { createAdminSupabaseClient } from "@/lib/auth";
import { openChat } from "@/lib/web-chat/service";
import ChatWindow from "./ChatWindow";
import s from "./chat.module.css";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

/** Read once for the preview and the page. */
const read = cache((id: string) => openChat(createAdminSupabaseClient(), id));

/** Apps show this under the link, so the customer sees the business and not J10. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const chat = await read((await params).id);
  const title = chat ? `Chat with ${chat.business}` : "Chat";
  const description = "Ask a question and get an answer here.";
  return { title: { absolute: title }, description, robots: { index: false, follow: false }, openGraph: { title, description, siteName: chat?.business }, twitter: { card: "summary", title, description } };
}

export default async function ChatPage({ params }: Props) {
  const chat = await read((await params).id);
  if (!chat) {
    return <main className={s.closed}><h1>This chat is closed</h1><p>Please contact the business another way.</p></main>;
  }
  return <ChatWindow id={chat.id} business={chat.business} privacyUrl={chat.privacyUrl} />;
}
