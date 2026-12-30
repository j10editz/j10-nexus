"use client";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import { useCopy } from "./CopyLink";
import s from "./connections.module.css";

/** These apps answer by themselves for free. Their reply carries the link to the J10 chat, so no approval from Meta is needed. */
export default function AutoReplySheet({ app, link, onApproved, onClose }: { app: "facebook" | "whatsapp"; link: string; onApproved: () => void; onClose: () => void }) {
  const [copied, copy] = useCopy();
  const reply = `Thanks for writing! For a quick answer, tap here: ${link}\nPara una respuesta rápida, toque el enlace.`;
  return (
    <Sheet title={app === "facebook" ? "Facebook and Instagram" : "WhatsApp"} onClose={onClose}>
      <p className={s.text}>Customers who write to you get this message. They tap the link and J10 answers them there.</p>
      <ol className={s.steps}>
        <li>Copy this message.<code className={s.code}>{reply}</code><button type="button" className="j10-gold-button" onClick={() => void copy(reply)}>{copied ? "Copied" : "Copy message"}</button></li>
        {app === "facebook" ? (
          <>
            <li>Open <a href="https://business.facebook.com/latest/inbox" target="_blank" rel="noreferrer"><u>your Meta inbox</u></a> and choose your Page at the top left. Then open <b>Automations</b>, <b>Create automation</b>, <b>Auto reply</b>.</li>
            <li>Choose Messenger and Instagram, paste the message, turn it on and save.</li>
            <li>Test it: ask a friend to send “hi” to your Page. Facebook only replies this way to people writing for the first time.</li>
          </>
        ) : (
          <>
            <li>On your phone, open the <b>WhatsApp Business</b> app. Then open <b>Tools</b>, <b>Greeting message</b>.</li>
            <li>Turn it on, paste the message and save.</li>
            <li>Test it: ask a friend who never wrote to you to send “hi”.</li>
          </>
        )}
      </ol>
      <p className={s.text}>Need help? We set this up with you. Never send anyone your password.</p>
      <div className={ui.sheetFoot}>
        {app === "whatsapp" && <button type="button" className={s.leave} onClick={onApproved}>Meta approved my number</button>}
        <button type="button" className={ui.plain} onClick={onClose}>Done</button>
      </div>
    </Sheet>
  );
}
