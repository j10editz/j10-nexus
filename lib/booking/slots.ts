import type { BookingSettings } from "./settings";
import { addDays, localTime, momentOf, weekday } from "./time";

/** Something already taking a place. `all` blocks the whole business, like a vacation. */
export interface Busy {
  start: number;
  end: number;
  all?: boolean;
}

export const BOOKING_DAYS_AHEAD = 60;
const STEP = 30;

/** The most things that run at the same moment between two times. */
export function busiest(busy: Busy[], start: number, end: number) {
  const inside = busy.filter((item) => item.start < end && item.end > start);
  if (inside.some((item) => item.all)) return Infinity;
  return Math.max(0, ...[start, ...inside.map((item) => Math.max(item.start, start))].map((at) => inside.filter((item) => item.start <= at && item.end > at).length));
}

export interface Calendar {
  settings: BookingSettings;
  zone: string;
  now: Date;
  busy: Busy[];
}

/** Whether one exact time can be booked: open, far enough ahead, and not full. */
export function isFree({ settings, zone, now, busy }: Calendar, at: Date, minutes: number) {
  const start = at.getTime();
  const local = localTime(at, zone);
  if (start < now.getTime() + settings.noticeMinutes * 60_000 || local.day > addDays(localTime(now, zone).day, BOOKING_DAYS_AHEAD)) return false;
  if (settings.daysOff.includes(local.day)) return false;
  const open = settings.hours[weekday(local.day)].some(([from, to]) => local.minutes >= from && local.minutes + minutes <= to);
  return open && busiest(busy, start, start + minutes * 60_000) < settings.capacity;
}

/** Every free start on one day. */
export function freeSlots(calendar: Calendar, day: string, minutes: number): Date[] {
  const starts = new Set(calendar.settings.hours[weekday(day)].flatMap(([from, to]) => {
    const list: number[] = [];
    for (let at = from; at + minutes <= to; at += STEP) list.push(at);
    return list;
  }));
  return [...starts]
    .map((start) => momentOf(day, start, calendar.zone))
    .filter((at): at is Date => at !== null && isFree(calendar, at, minutes));
}

/** The next free times from a day on: two a day, so the customer sees more than one day. */
export function nextFree(calendar: Calendar, from: string, minutes: number, fits: (minutes: number) => boolean = () => true, count = 4): Date[] {
  const last = addDays(localTime(calendar.now, calendar.zone).day, BOOKING_DAYS_AHEAD);
  const found: Date[] = [];
  for (let day = from; day <= last && found.length < count; day = addDays(day, 1)) {
    found.push(...spread(freeSlots(calendar, day, minutes).filter((at) => fits(localTime(at, calendar.zone).minutes)), 2));
  }
  return found.slice(0, count);
}

/** A few times from across the day instead of the first ones in a row. */
export function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, index) => items[Math.floor((index * items.length) / count)]);
}
