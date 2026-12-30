"use client";

import Sheet from "@/components/dashboard/Sheet";
import ui from "@/components/dashboard/ui.module.css";
import s from "./connections.module.css";

/** Google sends the customer to the owner's own app, and the automatic reply there leads to J10. */
export default function GoogleSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Google profile" onClose={onClose}>
      <p className={s.text}>People who find you on Google can tap <b>Chat</b> and write to your WhatsApp or Messenger. You answer there like today.</p>
      <ol className={s.steps}>
        <li>First set up the automatic reply for WhatsApp or Facebook in Connections, so J10 can help too.</li>
        <li>Open <a href="https://business.google.com/" target="_blank" rel="noreferrer"><u>your Google profile</u></a>. Choose <b>Edit profile</b>, then <b>Contact</b>. Next to <b>Chat</b>, choose <b>Edit</b>.</li>
        <li>Choose <b>WhatsApp</b> and write <code className={s.code}>https://wa.me/1 and your number, only digits</code>Or choose <b>Facebook Messenger</b> and write <code className={s.code}>https://m.me/your Page name</code></li>
        <li>Save. Then find your business on Google and tap <b>Chat</b> to test it.</li>
      </ol>
      <p className={s.text}>Your profile must be verified. Google does not offer Chat in every region, so you may not see it.</p>
      <div className={ui.sheetFoot}><button type="button" className={ui.plain} onClick={onClose}>Done</button></div>
    </Sheet>
  );
}
