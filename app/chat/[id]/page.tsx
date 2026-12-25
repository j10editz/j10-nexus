import type { Metadata } from "next";
import { createAdminSupabaseClient } from "@/lib/auth";
import { openChat } from "@/lib/web-chat/service";
import ChatWindow from "./ChatWindow";
import s from "./chat.module.css";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: { absolute: "Chat" }, robots: { index: false, follow: false } };

export default async function ChatPage({ params }: Props) {
  const chat = await openChat(createAdminSupabaseClient(), (await params).id);
  if (!chat) {
    return <main className={s.closed}><h1>This chat is closed</h1><p>Please contact the business another way.</p></main>;
  }
  return <ChatWindow id={chat.id} business={chat.business} privacyUrl={chat.privacyUrl} />;
}
