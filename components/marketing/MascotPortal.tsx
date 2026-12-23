"use client";
import Image from "next/image";
import type { PointerEvent } from "react";
import s from "./mascot-portal.module.css";

/** Leans the mascot a few pixels toward the cursor. */
function follow(e: PointerEvent<HTMLDivElement>) {
  if (e.pointerType !== "mouse") return;
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--px", String((e.clientX - box.left) / box.width - 0.5));
  e.currentTarget.style.setProperty("--py", String((e.clientY - box.top) / box.height - 0.5));
}
function settle(e: PointerEvent<HTMLDivElement>) {
  e.currentTarget.style.removeProperty("--px");
  e.currentTarget.style.removeProperty("--py");
}

/** The mascot seen inside its ring: the ring clips the torso so the two read as one object. */
export default function MascotPortal({ className = "", priority = false }: { className?: string; priority?: boolean }) {
  return (
    <div className={`${s.portal} ${className}`} onPointerMove={follow} onPointerLeave={settle}>
      <span className={s.halo} aria-hidden="true" />
      <span className={s.orbit} aria-hidden="true" />
      <span className={s.sweep} aria-hidden="true" />
      <div className={s.window}>
        <div className={s.lean}>
          <Image src="/brand/j10-mascot-portal.webp" alt="J10 AI operator" width={960} height={960} unoptimized priority={priority} className={s.mascot} />
        </div>
        <span className={s.floor} aria-hidden="true" />
      </div>
      <span className={s.rim} aria-hidden="true" />
    </div>
  );
}
