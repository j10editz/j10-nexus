"use client";

import { useEffect, useRef, useState } from "react";
import { BadgeCheck, Brain, MessageCircle, MessageCircleQuestion, Pause, Play, UserRoundCheck } from "lucide-react";
import J10Buddy, { type BuddyMood } from "@/components/brand/J10Buddy";
import s from "./j10-at-work.module.css";

type Step = { name: string; mood: BuddyMood; icon: typeof Brain; title: string; detail: string; from?: "customer" | "j10"; bubble?: string };

const steps: Step[] = [
  { name: "Message", mood: "wave", icon: MessageCircle, title: "A customer writes in", detail: "J10 is there right away, even after hours.", from: "customer", bubble: "Our water heater is leaking. Can someone come today?" },
  { name: "Think", mood: "think", icon: Brain, title: "J10 thinks", detail: "It checks the services, prices and rules you approved. If it doesn't know, it says so." },
  { name: "Ask", mood: "ask", icon: MessageCircleQuestion, title: "J10 asks the right question", detail: "Your questions, asked every time.", from: "j10", bubble: "Sorry to hear that. Is the water still running, and what's the address?" },
  { name: "Save", mood: "work", icon: UserRoundCheck, title: "J10 writes it all down", detail: "Name, contact and the full conversation go into your inbox.", from: "customer", bubble: "Yes, it's running. 24 Oak Street, around 3 works." },
  { name: "Job", mood: "celebrate", icon: BadgeCheck, title: "The job is ready for you", detail: "You confirm the time, or take over the chat yourself.", from: "j10", bubble: "Got it. The team will confirm 3:00 PM with you shortly." },
];

const RUN_MS = 1100;
const ACT_MS = 2900;
const stop = (index: number) => 10 + index * 20;

/** An example job, played out by the mascot. Pauses off screen, and stands still when motion is turned off. */
export default function J10AtWork() {
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [playing, setPlaying] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const wantsToPlay = useRef(true);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => setPlaying(entry.isIntersecting && wantsToPlay.current), { threshold: 0.35 });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (running) {
      const timer = window.setTimeout(() => setRunning(false), RUN_MS);
      return () => window.clearTimeout(timer);
    }
    if (!playing) return;
    const timer = window.setTimeout(() => go((step + 1) % steps.length), ACT_MS);
    return () => window.clearTimeout(timer);
  }, [playing, running, step]);

  function go(next: number) {
    setStep(next);
    setRunning(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  const current = steps[step];
  // The chat keeps every bubble so far; the newest appears once J10 arrives.
  const bubbles = steps.slice(0, running ? step : step + 1).filter((item) => item.bubble);

  return (
    <section className={s.section} aria-labelledby="j10-at-work">
      <header>
        <p>Watch J10 work</p>
        <h2 id="j10-at-work">One message in. <span>One job ready.</span></h2>
      </header>

      <div className={s.stage} ref={stage}>
        <div className={s.scene}>
          <div className={s.track}>
            <span className={s.progress} style={{ width: `${stop(step)}%` }} />
            {steps.map((item, index) => (
              <button
                key={item.name}
                type="button"
                className={s.stop}
                style={{ left: `${stop(index)}%` }}
                data-state={index === step ? "now" : index < step ? "done" : undefined}
                aria-current={index === step ? "step" : undefined}
                onClick={() => go(index)}
              >
                <i><item.icon size={19} /></i>
                {item.name}
              </button>
            ))}
          </div>
          <div className={s.runner} data-reset={step === 0 || undefined} style={{ left: `${stop(step)}%` }}>
            <J10Buddy mood={running ? "run" : current.mood} size={230} label={`J10 mascot: ${current.title}`} />
          </div>
        </div>

        <div className={s.side}>
          <div className={s.caption} key={step}>
            <strong>{current.title}</strong>
            <p>{current.detail}</p>
          </div>
          <div className={s.phone}>
            <small>Example conversation</small>
            {bubbles.map((item) => (
              <p key={item.name} data-from={item.from}>{item.bubble}</p>
            ))}
            {!running && current.mood === "think" && <p data-from="j10" className={s.typing} aria-label="J10 is thinking"><i /><i /><i /></p>}
          </div>
          <button
            type="button"
            className={s.toggle}
            onClick={() => {
              wantsToPlay.current = !playing;
              setPlaying(!playing);
            }}
          >
            {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? "Pause" : "Play"}
          </button>
        </div>
      </div>
    </section>
  );
}
