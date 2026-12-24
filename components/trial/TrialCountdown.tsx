"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import s from "./trial-countdown.module.css";

export type TrialBannerState = "active" | "under_12h" | "expired";

export interface TrialCountdownProps {
  endsAt: string | null;
  serverNow?: string | null;
  status?: string | null;
  className?: string;
  checkoutHref?: string;
  isDemoMode?: boolean;
  demoLabel?: string;
  onStateChange?: (state: TrialBannerState) => void;
}

export function TrialCountdown({
  endsAt,
  serverNow,
  status,
  className = "",
  checkoutHref = "/pricing",
  isDemoMode = false,
  demoLabel,
  onStateChange,
}: TrialCountdownProps) {
  const calculateRemaining = (offset = 0) => {
    if (!endsAt) return 0;
    const endMs = new Date(endsAt).getTime();
    if (Number.isNaN(endMs)) return 0;
    const nowMs = Date.now() + offset;
    return Math.max(0, endMs - nowMs);
  };

  const [remaining, setRemaining] = useState<number>(() => calculateRemaining(serverNow ? new Date(serverNow).getTime() - Date.now() || 0 : 0));

  useEffect(() => {
    // The server's clock counts, not the visitor's.
    const offset = serverNow ? new Date(serverNow).getTime() - Date.now() || 0 : 0;
    const tick = () => {
      setRemaining(calculateRemaining(offset));
    };
    tick();

    // Regular 1-second tick
    const timer = window.setInterval(tick, 1000);

    // Resync immediately on tab wake-up or window focus (handles tab suspension)
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        tick();
      }
    };
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [endsAt, serverNow]);

  const isExpired = status === "expired" || (Boolean(endsAt) && remaining <= 0);
  const isUnder12Hours = !isExpired && remaining > 0 && remaining < 12 * 3600 * 1000;
  const bannerState: TrialBannerState = isExpired ? "expired" : isUnder12Hours ? "under_12h" : "active";

  useEffect(() => {
    onStateChange?.(bannerState);
  }, [bannerState, onStateChange]);

  // If there is no trial end date and status is not expired, do not render a trial banner
  if (!endsAt && status !== "expired") {
    return null;
  }

  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);

  const text = isExpired
    ? ["Your free trial has ended", "J10 has stopped answering. This workspace is read-only until you choose a plan."]
    : isUnder12Hours
      ? [`Your free trial ends in ${hours}h ${minutes}m`, "Choose a plan so J10 keeps answering your customers."]
      : [`Free trial: ${hours}h ${minutes}m left`, isDemoMode ? demoLabel || "This is a demo." : "Everything is switched on. Nothing is charged."];

  return (
    <div data-testid="trial-countdown" data-trial-state={bannerState} className={`${s.banner} ${className}`}>
      <p><strong>{text[0]}</strong> <span>{text[1]}</span></p>
      <Link href={checkoutHref} data-testid="trial-checkout-cta">{bannerState === "active" ? "See plans" : "Choose a plan"}</Link>
    </div>
  );
}
