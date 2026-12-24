/** Returns the time zone when it is a real one. */
export function validTimeZone(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value.trim() }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Tells the bot what time it is at the business. A model has no clock of its own. */
export function clockPrompt(timezone: unknown, now = new Date()): string {
  const zone = validTimeZone(timezone);
  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", { timeZone: zone ?? "UTC", ...options }).format(date);

  if (!zone) {
    return `DATE AND TIME:
- It is about ${format(now, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}, but the business's local time is unknown.
- Never say whether the business is open right now. Ask for a full date instead of assuming what "today" or "tomorrow" means.`;
  }

  // Noon UTC on each local calendar day, so a clock change never skips or repeats a date.
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(now).split("-").map(Number);
  const days = Array.from({ length: 14 }, (_, offset) =>
    new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(
      new Date(Date.UTC(year, month - 1, day + offset, 12)),
    ),
  );
  return `DATE AND TIME:
- Right now at the business it is ${format(now, { weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })} (${zone}).
- Today is ${days[0]}, tomorrow is ${days[1]}. The days after that: ${days.slice(2).join("; ")}.
- Work out "tomorrow", "Friday" or "next week" from this list and repeat the exact date back. Compare the hours with the time above before saying whether the business is open. Never offer a time that has passed.
- Do not assume the business closes or changes its hours on a holiday unless the business information says so. On a public holiday, say the team will confirm.`;
}
