"use client";

import { useEffect, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";

import ui from "./ui.module.css";

/** One window style for the dashboard: centred on a laptop, from the bottom on a phone. */
export default function Sheet({ title, note, onClose, onBack, children }: {
  title: string;
  note?: string;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className={ui.shade}>
      <section className={ui.sheet} role="dialog" aria-modal="true" aria-label={title}>
        <header className={ui.sheetHead}>
          {onBack && <button type="button" className={ui.quietButton} onClick={onBack} aria-label="Back"><ArrowLeft size={19} /></button>}
          <div>
            <h2>{title}</h2>
            {note && <p>{note}</p>}
          </div>
          <button type="button" className={ui.quietButton} onClick={onClose} aria-label="Close"><X size={19} /></button>
        </header>
        <div className={ui.sheetBody}>{children}</div>
      </section>
    </div>
  );
}
