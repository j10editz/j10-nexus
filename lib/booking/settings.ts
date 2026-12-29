/** Minutes after midnight. */
export type OpenRange = [start: number, end: number];

export interface BookingSettings {
  enabled: boolean;
  /** Off: a free time is confirmed at once. On: the owner says yes first. */
  approveFirst: boolean;
  reminders: boolean;
  /** How many customers can be served at the same time. */
  capacity: number;
  /** How long before the visit a customer must book. */
  noticeMinutes: number;
  /** Used when the service has no length of its own. */
  length: number;
  /** One entry per weekday, Sunday first. An empty list is a closed day. */
  hours: OpenRange[][];
  daysOff: string[];
  /** The business's own Stripe payment link. Empty: no deposit is asked. */
  depositLink: string;
}

const WORKDAY: OpenRange[] = [[540, 1020]];
export const DEFAULT_BOOKING: BookingSettings = {
  enabled: false,
  approveFirst: false,
  reminders: true,
  capacity: 1,
  noticeMinutes: 120,
  length: 60,
  hours: [[], WORKDAY, WORKDAY, WORKDAY, WORKDAY, WORKDAY, []],
  daysOff: [],
  depositLink: "",
};

function whole(value: unknown, min: number, max: number, otherwise: number) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) && value !== null && value !== "" ? Math.min(max, Math.max(min, number)) : otherwise;
}

/** Refuses dates that do not exist, like February 31. */
const isDay = (day: string) => {
  const date = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
};

/** Only a live Stripe payment link is ever sent to a customer. Anything else becomes empty. */
export function stripeLink(value: unknown) {
  const link = String(value ?? "").trim().match(/^https:\/\/buy\.stripe\.com\/([A-Za-z0-9_]{6,100})\/?(?:\?.*)?$/);
  return link && !link[1].startsWith("test_") ? `https://buy.stripe.com/${link[1]}` : "";
}

/** Everything saved or typed goes through here, so a damaged value can never open a wrong time. */
export function bookingSettings(saved: unknown): BookingSettings {
  const raw = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const hours = Array.isArray(raw.hours) && raw.hours.length === 7
    ? raw.hours.map((ranges) =>
        (Array.isArray(ranges) ? ranges : [])
          .filter((range): range is OpenRange => Array.isArray(range) && range.every((minute) => Number.isInteger(minute)) && range[0] >= 0 && range[1] <= 1440 && range[0] < range[1])
          .map(([start, end]): OpenRange => [start, end])
          .sort((a, b) => a[0] - b[0])
          .slice(0, 4),
      )
    : DEFAULT_BOOKING.hours;
  return {
    enabled: raw.enabled === true,
    approveFirst: raw.approveFirst === true,
    reminders: raw.reminders !== false,
    capacity: whole(raw.capacity, 1, 100, DEFAULT_BOOKING.capacity),
    noticeMinutes: whole(raw.noticeMinutes, 0, 14 * 1440, DEFAULT_BOOKING.noticeMinutes),
    length: whole(raw.length, 5, 720, DEFAULT_BOOKING.length),
    hours,
    daysOff: (Array.isArray(raw.daysOff) ? raw.daysOff : [])
      .filter((day): day is string => typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && isDay(day))
      .slice(0, 200),
    depositLink: stripeLink(raw.depositLink),
  };
}

/** Reads "45 min", "1.5 hours", "1h30" or "2 horas" from the service list. */
export function serviceMinutes(duration: unknown, otherwise: number) {
  const text = String(duration ?? "").toLowerCase().replace(",", ".");
  const hours = text.match(/(\d+(?:\.\d+)?)\s*h/);
  const minutes = text.match(/(\d+)\s*m/) ?? text.match(/h\s*(\d{1,2})\b/);
  const total = Math.round((hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0));
  return total >= 5 && total <= 720 ? total : otherwise;
}
