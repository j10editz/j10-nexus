"use client";

import { useEffect, useState } from "react";

/** A number that counts up once when it first appears. */
export default function CountUp({ value, format = String }: { value: number; format?: (value: number) => string }) {
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (!value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / 600);
      setShown(progress === 1 ? value : Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <>{format(shown)}</>;
}
