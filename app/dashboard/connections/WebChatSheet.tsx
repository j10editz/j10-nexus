"use client";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import CopyLink, { useCopy } from "./CopyLink";
import s from "./connections.module.css";

export default function WebChatSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [copied, copy] = useCopy();
  const { origin } = window.location;
  const code = `<script src="${origin}/chat.js" data-j10="${id}" async></script>`;
  return (
    <Sheet title="Website chat" onClose={onClose}>
      <ol className={s.steps}>
        <li>Copy this code.<code className={s.code}>{code}</code><button type="button" className="j10-gold-button" onClick={() => void copy(code)}>{copied ? "Copied" : "Copy code"}</button></li>
        <li>In your website settings, open <b>Custom code</b> and paste it before <b>&lt;/body&gt;</b>. Or send it to the person who runs your website.</li>
        <li>Open your website. The chat button is in the bottom right corner.</li>
      </ol>
      <div className={s.box}><strong>No website?</strong><p>Share this link. It opens the same chat.</p><CopyLink link={`${origin}/chat/${id}`} /></div>
      <div className={ui.sheetFoot}><button type="button" className={ui.plain} onClick={onClose}>Done</button></div>
    </Sheet>
  );
}
