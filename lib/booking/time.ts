const MINUTE = 60_000;
export const DAY_MS = 24 * 60 * MINUTE;

const clocks = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string) {
  let format = clocks.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
    });
    clocks.set(zone, format);
  }
  return format;
}

/** A calendar day as YYYY-MM-DD, and minutes after midnight, as people at the business read them. */
export function localTime(at: Date, zone: string): { day: string; minutes: number } {
  const part = Object.fromEntries(clock(zone).formatToParts(at).map(({ type, value }) => [type, Number(value)]));
  return { day: ymd(part.year, part.month, part.day), minutes: part.hour * 60 + part.minute };
}

/** The real moment of a local time, or null when the clocks jump over it that night. */
export function momentOf(day: string, minutes: number, zone: string): Date | null {
  const wanted = Date.parse(`${day}T00:00:00Z`) + minutes * MINUTE;
  const offset = (at: number) => {
    const local = localTime(new Date(at), zone);
    return Date.parse(`${local.day}T00:00:00Z`) + local.minutes * MINUTE - at;
  };
  let at = wanted - offset(wanted);
  at = wanted - offset(at);
  const check = localTime(new Date(at), zone);
  const expected = new Date(wanted).toISOString();
  return check.day === expected.slice(0, 10) && check.minutes === minutes % 1440 ? new Date(at) : null;
}

export const ymd = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T12:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
/** 0 is Sunday. */
export const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

export type Lang = "en" | "es";
const LOCALE = { en: "en-US", es: "es-US" };

export const sayDay = (day: string, lang: Lang) =>
  new Intl.DateTimeFormat(LOCALE[lang], { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }).format(new Date(`${day}T12:00:00Z`));

/** "Thu, Dec 25 at 3:00 PM", without the narrow space that would make a text cost double. */
export function sayWhen(at: Date, zone: string, lang: Lang) {
  const time = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(at);
  return `${sayDay(localTime(at, zone).day, lang)} ${lang === "es" ? "a las" : "at"} ${time}`.replace(/[\u202f\u00a0]/g, " ");
}
