import { useId } from "react";
import s from "./j10-buddy.module.css";

export type BuddyMood = "idle" | "wave" | "run" | "think" | "ask" | "work" | "celebrate" | "oops";

/** Leg and arm share one shape per side, so both sides move with the same joints. */
function Leg({ side, x, body, gold }: { side: "back" | "front"; x: number; body: string; gold: string }) {
  return (
    <g className={`${s.thigh} ${s[side]}`} style={{ transformOrigin: `${x}px 168px` }}>
      <path d={`M${x - 10} 164h20l-1 32q-9 6-18 0z`} fill={body} className={s.edge} />
      <g className={s.shin} style={{ transformOrigin: `${x}px 194px` }}>
        <path d={`M${x - 9} 192h18l1 24h-20z`} fill={body} className={s.edge} />
        <circle cx={x} cy={196} r={5} className={s.knee} />
        <path d={`M${x - 12} 213h23q15 3 17 14v5h-40z`} fill={body} className={s.edge} />
        <path d={`M${x - 12} 231h40`} stroke={gold} strokeWidth={2.4} strokeLinecap="round" />
      </g>
    </g>
  );
}

function Arm({ side, x, body, gold }: { side: "back" | "front"; x: number; body: string; gold: string }) {
  return (
    <g className={`${s.arm} ${s[side]}`} style={{ transformOrigin: `${x}px 128px` }}>
      <path d={`M${x - 7} 124q7-7 14 0l-1 30h-12z`} fill={body} className={s.edge} />
      <g className={s.forearm} style={{ transformOrigin: `${x}px 152px` }}>
        <path d={`M${x - 7} 150h14l2 20h-18z`} fill={body} className={s.edge} />
        <path d={`M${x - 9} 169h18`} stroke={gold} strokeWidth={3.4} strokeLinecap="round" />
        <circle cx={x} cy={179} r={8.5} fill={body} className={s.edge} />
        <circle cx={x + 7} cy={175} r={3.6} fill={body} className={s.edge} />
      </g>
    </g>
  );
}

/** The J10 mascot as a jointed character. Decorative unless a label is given. */
export default function J10Buddy({
  mood = "idle",
  size = 160,
  label,
  className = "",
}: {
  mood?: BuddyMood;
  size?: number;
  label?: string;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const body = `url(#${id}b)`;
  const gold = `url(#${id}g)`;

  return (
    <svg
      viewBox="0 0 200 244"
      width={size}
      height={size * 1.22}
      className={`${s.buddy} ${className}`}
      data-mood={mood}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b3a52" />
          <stop offset=".45" stopColor="#191825" />
          <stop offset="1" stopColor="#07070c" />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff0c4" />
          <stop offset=".5" stopColor="#d9b85f" />
          <stop offset="1" stopColor="#8f6a24" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a1446" />
          <stop offset=".55" stopColor="#2f6bff" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6d7dff" />
          <stop offset=".5" stopColor="#a855f7" />
          <stop offset="1" stopColor="#00d9ff" />
        </linearGradient>
        <radialGradient id={`${id}v`} cx=".5" cy=".35" r=".8">
          <stop offset="0" stopColor="#151233" />
          <stop offset="1" stopColor="#020205" />
        </radialGradient>
      </defs>

      <ellipse cx="102" cy="236" rx="42" ry="5" className={s.shadow} />

      <g className={s.speed} stroke={gold} strokeWidth="3" strokeLinecap="round">
        <path d="M2 128h30" /><path d="M-8 158h34" /><path d="M6 188h24" />
      </g>

      <g className={s.whole}>
        <g className={s.cape}>
          <path d="M92 118C70 128 46 146 8 158c14 8 18 24 38 32 22 2 44-8 56-26z" fill={`url(#${id}c)`} opacity=".9" />
          <path d="M8 158c14 8 18 24 38 32 22 2 44-8 56-26" fill="none" stroke={gold} strokeWidth="2.2" />
          <path d="M90 126c-14 14-30 26-52 38M94 134c-8 18-22 34-38 46" fill="none" stroke="#b9c8ff" strokeOpacity=".4" />
        </g>

        <Arm side="back" x={82} body={body} gold={gold} />
        <Leg side="back" x={92} body={body} gold={gold} />
        <Leg side="front" x={113} body={body} gold={gold} />

        <g className={s.torso}>
          <path d="M76 120q26-10 52 0c4 20-1 40-8 52q-17 7-35 0c-8-13-13-32-9-52z" fill={body} className={s.edge} />
          <path d="M80 121l22 44 22-44" fill="none" stroke={gold} strokeWidth="2.4" strokeLinejoin="round" />
          <image href="/brand/j10-logo.png" x="91" y="122" width="23" height="23" className={s.logo} />
          <path d="M84 170q18 7 37 0" fill="none" stroke={gold} strokeWidth="3" />
        </g>

        <g className={s.head}>
          <path
            d="M40 86C36 64 46 46 60 40 60 24 68 9 84 3c3 13 6 22 12 28 14-2 28 0 39 6 4-11 11-19 22-22 3 14 1 27-3 36 13 12 17 28 9 42-10 19-36 27-62 25C70 116 44 106 40 86z"
            fill={body}
            stroke={`url(#${id}h)`}
            strokeWidth="2.4"
          />
          <path d="M84 3c3 13 6 22 12 28M157 15c-2 13-5 23-10 30" fill="none" stroke={gold} strokeWidth="1.8" opacity=".9" />
          <ellipse cx="108" cy="78" rx="47" ry="32" fill={`url(#${id}v)`} stroke={gold} strokeWidth="4" transform="rotate(4 108 78)" />
          <path d="M72 62q30-20 66-6" fill="none" stroke="#fff" strokeOpacity=".16" strokeWidth="4" strokeLinecap="round" />

          <g className={s.eyes}>
            <g className={s.happy}><path d="M80 82q10-15 21 0M118 84q10-15 21 0" /></g>
            <g className={s.open}><rect x="84" y="66" width="12" height="22" rx="6" /><rect x="121" y="68" width="12" height="22" rx="6" /></g>
            <g className={s.sad}><path d="M80 82l20-9M139 82l-20-9" /></g>
          </g>
        </g>

        <g className={s.panel}>
          <path d="M122 172l46-9 8 34-46 8z" fill="#120d29" fillOpacity=".9" stroke={gold} strokeWidth="2" />
          <path d="M131 180l28-5M133 188l34-6M135 196l20-4" stroke="#00d9ff" strokeWidth="2.4" strokeLinecap="round" className={s.lines} />
        </g>

        <Arm side="front" x={122} body={body} gold={gold} />
      </g>

      <g className={s.dots} fill={gold}><circle cx="150" cy="24" r="4" /><circle cx="166" cy="16" r="6" /><circle cx="185" cy="8" r="8" /></g>
      <text x="164" y="40" className={s.mark} fill={gold}>?</text>
      <g className={s.confetti}>
        {["#d9b85f", "#a855f7", "#00d9ff", "#fff0c4", "#2f6bff", "#d9b85f", "#a855f7", "#fff0c4"].map((color, i) => (
          <rect key={i} x={98} y={60} width="6" height="9" rx="1.5" fill={color} style={{ "--a": `${i * 45 + 12}deg`, animationDelay: `${(i % 3) * 0.09}s` } as React.CSSProperties} />
        ))}
      </g>
    </svg>
  );
}
