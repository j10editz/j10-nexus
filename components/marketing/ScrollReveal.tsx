"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const TARGETS = "main h2, main article, main form, main [data-reveal], footer nav > div";

/**
 * Staggered entrance for content below the fold. Uses the Web Animations API on
 * `translate`, so nothing is hidden without JavaScript and hover transforms still work.
 */
export default function ScrollReveal() {
  const pathname = usePathname();
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const waiting = new Map<Element, Animation>();
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          waiting.get(entry.target)?.play();
          waiting.delete(entry.target);
          observer.unobserve(entry.target);
        }),
      { rootMargin: "0px 0px -8% 0px" },
    );
    document.querySelectorAll(TARGETS).forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight) return;
      const order = Array.from(el.parentElement?.children ?? []).indexOf(el);
      const animation = el.animate(
        [{ opacity: 0, translate: "0 20px" }, { opacity: 1, translate: "0 0" }],
        { duration: 420, delay: Math.min(order, 3) * 60, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" },
      );
      animation.pause();
      waiting.set(el, animation);
      observer.observe(el);
    });
    return () => {
      observer.disconnect();
      waiting.forEach((animation) => animation.cancel());
    };
  }, [pathname]);
  return null;
}
