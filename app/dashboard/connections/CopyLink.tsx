"use client";

import { useState } from "react";

import ui from "@/components/dashboard/ui.module.css";
import s from "./connections.module.css";

export function useCopy() {
  const [copied, setCopied] = useState(false);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link:", text);
    }
  }
  return [copied, copy] as const;
}

export default function CopyLink({ link }: { link: string }) {
  const [copied, copy] = useCopy();
  return (
    <div className={s.link}>
      <input readOnly value={link} aria-label="Customer link" onFocus={(event) => event.target.select()} />
      <button type="button" className={ui.plain} onClick={() => void copy(link)}>{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}
