"use client";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import CopyLink, { useCopy } from "./CopyLink";
import ScanSign from "./ScanSign";
import s from "./connections.module.css";

export default function WebChatSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [copied, copy] = useCopy();
  const [formCopied, copyForm] = useCopy();
  const [replyCopied, copyReply] = useCopy();
  const { origin } = window.location;
  const code = `<script src="${origin}/chat.js" data-j10="${id}" async></script>`;
  const form = `<iframe src="${origin}/chat/${id}/quote" title="Request a quote" style="width:100%;max-width:600px;height:640px;border:0"></iframe>`;
  const reply = `Thanks for writing! For a quick answer, tap here: ${origin}/chat/${id}\nPara una respuesta rápida, toque el enlace.`;
  return (
    <Sheet title="Website chat" onClose={onClose}>
      <ol className={s.steps}>
        <li>Copy this code.<code className={s.code}>{code}</code><button type="button" className="j10-gold-button" onClick={() => void copy(code)}>{copied ? "Copied" : "Copy code"}</button></li>
        <li>In your website settings, open <b>Custom code</b> and paste it before <b>&lt;/body&gt;</b>. Or send it to the person who runs your website.</li>
        <li>Open your website. The chat button is in the bottom right corner.</li>
      </ol>
      <div className={s.box}><strong>No website?</strong><p>Share this link. It opens the same chat. Put it in your Instagram or Facebook bio, or on your Google profile.</p><CopyLink link={`${origin}/chat/${id}`} /></div>
      <div className={s.box}>
        <strong>Instagram, Facebook and WhatsApp</strong>
        <p>Turn on their free automatic reply and paste this message. Customers tap the link and this chat answers them.</p>
        <code className={s.code}>{reply}</code>
        <button type="button" className={`${ui.plain} ${s.wide} ${s.below}`} onClick={() => void copyReply(reply)}>{replyCopied ? "Copied" : "Copy message"}</button>
        <p><b>Instagram and Facebook:</b> in Meta Business Suite, open Inbox, Automations, Create automation, Auto reply.</p>
        <p><b>WhatsApp Business app:</b> open Tools, Greeting message.</p>
      </div>
      <ScanSign link={`${origin}/chat/${id}`} />
      <div className={s.box}>
        <strong>Quote form</strong><p>Customers ask for a price. It arrives in your inbox and you get an alert. Share the link, or paste the code on a page of your website.</p>
        <CopyLink link={`${origin}/chat/${id}/quote`} />
        <button type="button" className={`${ui.plain} ${s.wide} ${s.below}`} onClick={() => void copyForm(form)}>{formCopied ? "Copied" : "Copy form code"}</button>
      </div>
      <div className={ui.sheetFoot}><button type="button" className={ui.plain} onClick={onClose}>Done</button></div>
    </Sheet>
  );
}
