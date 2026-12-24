"use client";

import J10Buddy from "@/components/brand/J10Buddy";

type J10ThinkingStateProps = {
  label?: string;
};

export default function J10ThinkingState({
  label = "J10 is preparing your command center",
}: J10ThinkingStateProps) {
  return (
    <div className="j10-thinking" role="status" aria-live="polite">
      <div className="j10-thinking__halo" aria-hidden="true" />
      <div className="j10-thinking__mascot">
        <J10Buddy mood="think" size={150} />
      </div>
      <p>{label}</p>
      <div className="j10-thinking__dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}
