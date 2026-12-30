import { industryId, INDUSTRY_PACKS, type IndustryPack } from "@/lib/industries/packs";
import { serviceMinutes, type BookingSettings } from "./settings";
import { BOOKING_DAYS_AHEAD, freeSlots, isFree, nextFree, spread, type Busy } from "./slots";
import { addDays, DAY_MS, localTime, momentOf, sayDay, sayWhen, type Lang } from "./time";
import {
  givesUp, languageOf, matchService, plain, readChoice, readDay, readTimes, readWindow, saysNo, saysYes, wantsBooking, wantsChange,
} from "./understand";

/** Where one customer is in the conversation. Kept on the inbox thread, never sent to an AI. */
export interface BookingState {
  step: "service" | "when" | "confirm" | "name" | "detail" | "change" | "which" | "cancel";
  lang: Lang;
  at: string;
  /** The message this state answered, and the answer, so a retried message gets the same reply. */
  key?: string;
  reply?: string;
  service?: string;
  /** The customer's own words when they do not match a listed service. */
  need?: string;
  /** The message that started this, read again for a day once the service is known. */
  first?: string;
  offered?: string[];
  slot?: string;
  name?: string;
  detail?: string;
  /** The booking being moved or canceled. */
  booking?: string;
  open?: { id: string; label: string; service: string; at: string; minutes: number; confirmed?: boolean }[];
  move?: boolean;
  missed?: number;
}

export interface OpenBooking {
  id: string;
  title: string;
  service: string;
  at: Date;
  minutes: number;
  /** The customer already heard yes once, so a deposit is not asked again. */
  confirmed?: boolean;
  name?: string;
  detail?: string;
}

export interface BookingRequest {
  service: string;
  at: Date;
  minutes: number;
  name: string;
  detail: string;
  lang: Lang;
  replace?: string;
}

/** What the conversation needs from the outside. The simulator passes stand-ins that save nothing. */
export interface BookingDesk {
  busy(from: Date, to: Date): Promise<Busy[]>;
  /** "full" when somebody else took the time a moment ago. */
  reserve(request: BookingRequest): Promise<"booked" | "pending" | "full">;
  upcoming(): Promise<OpenBooking[]>;
  cancel(id: string): Promise<boolean>;
}

export interface BookingTurn {
  text: string;
  state: BookingState | null;
  settings: BookingSettings;
  zone: string;
  services: { name: string; duration?: string }[];
  industry: unknown;
  contactName: string;
  now: Date;
  desk: BookingDesk;
}

export const DEPOSIT = {
  en: (link: string) => `Please pay the deposit here: ${link}`,
  es: (link: string) => `Por favor, pague el depósito aquí: ${link}`,
};

const HOURS_KEPT = 24;
const SAY = {
  en: {
    service: "What would you like to book?",
    openings: "Next free times:",
    on: (day: string) => `Free on ${day}:`,
    pick: "Reply with a number, or tell me another day or time.",
    none: "I have no free time to offer right now. Your message is saved for the team.",
    closed: (day: string) => `Nothing free on ${day}.`,
    notAt: (when: string) => `${when} is not free.`,
    free: (when: string) => `${when} is free.`,
    confirm: "Reply YES to book it, or tell me another time.",
    name: "What name should it be under?",
    taken: "Sorry, somebody just took that time.",
    booked: (what: string) => `Booked: ${what}. To move or cancel it, reply CHANGE.`,
    pending: (what: string) => `Request sent: ${what}. This is not confirmed yet. The team will answer you here. To change it, reply CHANGE.`,
    dropped: "OK, nothing was booked. Write BOOK any time.",
    when: "Which day and time would you like? For example: tomorrow at 3 PM.",
    far: `I can book up to ${BOOKING_DAYS_AHEAD} days ahead.`,
    noBooking: "I can't find an open booking in this chat. Tell me the name and time it is under, and ask for a person if you need the team.",
    which: "Which one?",
    change: (what: string) => `Your booking: ${what}.\n1. Move it\n2. Cancel it\n3. Keep it`,
    cancel: (what: string) => `Cancel ${what}? Reply YES to cancel it, or NO to keep it.`,
    canceled: "Your booking is canceled.",
    kept: "OK, your booking stays as it is.",
    late: "That booking can no longer be changed here. Ask for a person and the team will help.",
    appointment: "Appointment",
    for: "for",
  },
  es: {
    service: "¿Qué le gustaría reservar?",
    openings: "Próximas horas libres:",
    on: (day: string) => `Libre el ${day}:`,
    pick: "Responda con un número, o dígame otro día u hora.",
    none: "Ahora no tengo horas libres. Su mensaje queda guardado para el equipo.",
    closed: (day: string) => `No hay nada libre el ${day}.`,
    notAt: (when: string) => `${when} no está libre.`,
    free: (when: string) => `${when} está libre.`,
    confirm: "Responda SÍ para reservar, o dígame otra hora.",
    name: "¿A nombre de quién?",
    taken: "Lo siento, alguien acaba de tomar esa hora.",
    booked: (what: string) => `Reservado: ${what}. Para moverla o cancelarla, responda CAMBIAR.`,
    pending: (what: string) => `Solicitud enviada: ${what}. Aún no está confirmada. El equipo le responderá aquí. Para cambiarla, responda CAMBIAR.`,
    dropped: "De acuerdo, no se reservó nada. Escriba RESERVAR cuando quiera.",
    when: "¿Qué día y hora prefiere? Por ejemplo: mañana a las 3 PM.",
    far: `Puedo reservar hasta ${BOOKING_DAYS_AHEAD} días antes.`,
    noBooking: "No encuentro una reserva abierta en este chat. Dígame el nombre y la hora, y pida hablar con una persona si necesita al equipo.",
    which: "¿Cuál?",
    change: (what: string) => `Su reserva: ${what}.\n1. Moverla\n2. Cancelarla\n3. Dejarla igual`,
    cancel: (what: string) => `¿Cancelar ${what}? Responda SÍ para cancelarla o NO para dejarla.`,
    canceled: "Su reserva está cancelada.",
    kept: "De acuerdo, su reserva queda igual.",
    late: "Esa reserva ya no se puede cambiar aquí. Pida hablar con una persona y el equipo le ayudará.",
    appointment: "Cita",
    for: "a nombre de",
  },
} as const;

const list = (items: string[]) => items.map((item, index) => `${index + 1}. ${item}`).join("\n");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Channels often fill the name with a number or a placeholder. */
export function realName(name: string) {
  const text = name.trim();
  return /\p{L}{2}/u.test(text) && !/^(unknown|customer|guest|visitor|contact|user|caller|telegram|whatsapp|sms|new|lead)\b/i.test(text) ? text.slice(0, 80) : "";
}

const cleanName = (text: string) =>
  text.replace(/^\s*(it'?s|i'?m|i am|my name is|name is|under|this is|soy|me llamo|mi nombre es|a nombre de)\s+/i, "").replace(/[.!]+$/, "").trim().slice(0, 80);

export interface BookingResult {
  reply: string;
  state: BookingState | null;
  /** The message described a danger, so the owner must know now. */
  danger?: boolean;
}

/**
 * One step of a booking. Fixed rules: no AI, no cost, and customer details stay in our own database.
 * Null means the message is not about booking and the normal assistant should answer.
 */
export async function bookingTurn(turn: BookingTurn): Promise<BookingResult | null> {
  const { text, settings, zone, now, desk } = turn;
  const pack: IndustryPack = INDUSTRY_PACKS[industryId(turn.industry)];
  const names = turn.services.map((service) => service.name.trim()).filter(Boolean);
  /** The message plus the usual names of the services it means, so "un corte" finds "Haircut". */
  const heard = (message: string) => [message, ...(pack.words ?? []).filter(([when]) => when.test(plain(message))).map(([, name]) => name)].join(" ");
  const today = localTime(now, zone).day;
  const active = turn.state && now.getTime() - Date.parse(turn.state.at) < HOURS_KEPT * 3_600_000 ? turn.state : null;
  const said = languageOf(text);
  const state: BookingState = { ...(active ?? { step: "when", lang: said }), at: now.toISOString() };
  if (said === "es") state.lang = "es";
  const say = SAY[state.lang];

  const danger = pack.danger;
  if (danger?.when.test(plain(text))) return { reply: danger[state.lang], state: null, danger: true };

  const moving = () => state.open?.find((item) => item.id === state.booking);
  const minutes = () => moving()?.minutes
    ?? serviceMinutes(turn.services.find((service) => service.name.trim() === state.service)?.duration, settings.length);
  const calendar = async (from: string, days: number) => {
    const busy = await desk.busy(new Date(Date.parse(`${from}T00:00:00Z`) - DAY_MS), new Date(Date.parse(`${addDays(from, days)}T00:00:00Z`) + 2 * DAY_MS));
    // A booking being moved does not stand in its own way.
    const own = busy.findIndex((item) => item.start === Date.parse(moving()?.at ?? ""));
    return { settings, zone, now, busy: busy.filter((_, index) => index !== own) };
  };
  const done = (reply: string) => ({ reply, state: null });
  const ask = (step: BookingState["step"], reply: string) => ({ reply, state: { ...state, step, missed: 0 } });

  const offer = async (lead: string, slots: Date[]) => {
    if (!slots.length) return done(say.none);
    state.offered = slots.map((slot) => slot.toISOString());
    state.slot = undefined;
    return ask("when", `${lead}\n${list(slots.map((slot) => capital(sayWhen(slot, zone, state.lang))))}\n${say.pick}`);
  };
  const next = async (lead = "", from = today, fits?: (minute: number) => boolean) => {
    const full = await calendar(today, BOOKING_DAYS_AHEAD);
    let slots = nextFree(full, from, minutes(), fits);
    if (!slots.length) slots = nextFree(full, today, minutes());
    return offer([lead, say.openings].filter(Boolean).join(" "), slots);
  };

  /** Looks for the day and time in the message. Undefined when it holds neither. */
  const readWhen = async () => {
    const day = readDay(text, today);
    const window = readWindow(text);
    const times = window && /\b(after|before|later than|despues de|antes de)\b/.test(plain(text)) ? [] : readTimes(text);
    if (!day && !times.length && !window) return undefined;
    if (day && (day < today || day > addDays(today, BOOKING_DAYS_AHEAD))) return next(say.far);

    const full = await calendar(today, BOOKING_DAYS_AHEAD);
    if (times.length) {
      // Without a day, take the first day that time is free.
      const days = day ? [day] : Array.from({ length: 14 }, (_, index) => addDays(today, index));
      for (const candidate of days) {
        const slot = times.map((time) => momentOf(candidate, time, zone)).find((at) => at && isFree(full, at, minutes()));
        if (slot) {
          state.slot = slot.toISOString();
          return finish(say.free(capital(sayWhen(slot, zone, state.lang))));
        }
      }
      if (day) {
        const free = freeSlots(full, day, minutes());
        const wanted = momentOf(day, times.find((time) => settings.hours.flat().some(([from, to]) => time >= from && time < to)) ?? times[times.length - 1], zone);
        const near = wanted ? [...free].sort((a, b) => Math.abs(+a - +wanted) - Math.abs(+b - +wanted)).slice(0, 3).sort((a, b) => +a - +b) : [];
        const lead = wanted ? say.notAt(capital(sayWhen(wanted, zone, state.lang))) : say.closed(sayDay(day, state.lang));
        return near.length ? offer(lead, near) : next(lead, day);
      }
      return next();
    }
    if (!day) return next("", today, window ?? undefined);
    const open = freeSlots(full, day, minutes()).filter((slot) => !window || window(localTime(slot, zone).minutes));
    return open.length ? offer(say.on(sayDay(day, state.lang)), spread(open, 4)) : next(say.closed(sayDay(day, state.lang)), day);
  };

  /** A time is chosen: ask only for what is still missing, then take it. */
  async function finish(lead: string, agreed = false) {
    const old = moving();
    if (!old) {
      state.name ??= realName(turn.contactName);
      if (!state.name) return ask("name", `${lead} ${say.name}`.trim());
      if (pack.detail && !state.detail && !pack.detail.known?.test(plain(state.need ?? ""))) return ask("detail", `${lead} ${pack.detail[state.lang]}`.trim());
    }
    // Every open question answered counts as a yes; a bare "is it free" does not.
    if (!agreed) return ask("confirm", `${lead} ${say.confirm}`.trim());

    const at = new Date(state.slot!);
    const service = old?.service ?? state.service ?? "";
    if (!isFree(await calendar(localTime(at, zone).day, 1), at, minutes())) return next(say.taken);
    const result = await desk.reserve({
      service, at, minutes: minutes(), name: state.name ?? "", detail: [state.need, state.detail].filter(Boolean).join(". "), lang: state.lang, replace: old?.id,
    });
    if (result === "full") return next(say.taken);
    const what = `${service || say.appointment}, ${sayWhen(at, zone, state.lang)}${state.name ? `, ${say.for} ${state.name}` : ""}`;
    if (result === "pending") return done(say.pending(what));
    return done(settings.depositLink && !old?.confirmed ? `${say.booked(what)}\n${DEPOSIT[state.lang](settings.depositLink)}` : say.booked(what));
  }

  const start = async () => {
    if (!pack.notice && text.length > 20) state.need = text.trim().slice(0, 300);
    state.service ??= matchService(heard(text), names) ?? (names.length === 1 ? names[0] : undefined);
    if (!state.service && names.length > 1) {
      state.first = text.slice(0, 200);
      return ask("service", `${say.service}\n${list(names.slice(0, 9))}`);
    }
    return (await readWhen()) ?? next();
  };

  const change = async (kind: "cancel" | "move" | "change") => {
    const open = await desk.upcoming();
    if (!open.length) return done(say.noBooking);
    state.open = open.slice(0, 9).map((item) => ({
      id: item.id, service: item.service, at: item.at.toISOString(), minutes: item.minutes, confirmed: item.confirmed, label: `${item.service || say.appointment}, ${sayWhen(item.at, zone, state.lang)}`,
    }));
    state.move = kind === "move" ? true : kind === "cancel" ? false : undefined;
    if (open.length > 1) return ask("which", `${say.which}\n${list(state.open.map((item) => item.label))}`);
    return act(state.open[0].id);
  };
  const act = async (id: string) => {
    state.booking = id;
    const label = state.open!.find((item) => item.id === id)!.label;
    if (state.move === undefined) return ask("change", say.change(label));
    return state.move ? (await readWhen()) ?? next() : ask("cancel", say.cancel(label));
  };

  // Nothing in progress: only a clear request starts a booking.
  const wants = wantsChange(text);
  if (!active) {
    if (wants) return change(wants);
    return wantsBooking(heard(text), names, today) ? start() : null;
  }

  /** Repeats the question once, then leaves the message to the normal assistant. */
  const again = (question: string) => {
    if (text.includes("?")) return null;
    if ((state.missed ?? 0) >= 1) return null;
    return { reply: question, state: { ...state, missed: (state.missed ?? 0) + 1 } };
  };

  if (state.step === "cancel") {
    if (saysYes(text) || /^cancel/.test(plain(text))) return done((await desk.cancel(state.booking!)) ? say.canceled : say.late);
    return saysNo(text) || givesUp(text) ? done(say.kept) : again(say.cancel(state.open![0].label));
  }
  if (state.step === "change") {
    const choice = readChoice(text) ?? (wants === "move" || /\b(move|mover)\b/.test(plain(text)) ? 1 : wants === "cancel" ? 2 : saysNo(text) || /\b(keep|dejar)/.test(plain(text)) ? 3 : null);
    if (choice === 3) return done(say.kept);
    if (choice !== 1 && choice !== 2) return again(say.change(moving()!.label));
    state.move = choice === 1;
    return act(state.booking!);
  }
  if (state.step === "which") {
    const picked = state.open![(readChoice(text) ?? 0) - 1];
    if (picked) return act(picked.id);
    return givesUp(text) || saysNo(text) ? done(say.kept) : again(`${say.which}\n${list(state.open!.map((item) => item.label))}`);
  }

  if (givesUp(text)) return done(state.booking ? say.kept : say.dropped);
  if (wants && wants !== "change" && !state.slot) return change(wants);

  if (state.step === "service") {
    const choice = readChoice(text);
    const first = state.first ?? "";
    state.service = (choice && names[choice - 1]) || matchService(heard(text), names) || undefined;
    if (!state.service) {
      if (choice || text.includes("?") || saysYes(text) || saysNo(text)) return again(`${say.service}\n${list(names.slice(0, 9))}`);
      if (!pack.notice) state.need = [state.need, text.trim().slice(0, 200)].filter(Boolean).join(". ");
    }
    if (readDay(text, today) || readTimes(text).length || readWindow(text)) return (await readWhen()) ?? next();
    // The day may have come with the first message.
    const inner = await bookingTurn({ ...turn, text: first, state: { ...state, step: "when", missed: 0 } });
    return inner && (readDay(first, today) || readTimes(first).length || readWindow(first)) ? inner : next();
  }

  if (state.step === "name") {
    if (text.includes("?")) return null;
    if (saysNo(text)) return next();
    if (readTimes(text).length) return (await readWhen()) ?? next();
    if (saysYes(text) && text.trim().length < 5) return again(say.name);
    state.name = realName(cleanName(text));
    return state.name ? finish("", true) : again(say.name);
  }
  if (state.step === "detail") {
    if (saysNo(text) && plain(text).length < 12) return next();
    if (/^[^.!]*\?\s*$/.test(text) && text.length < 80) return null;
    state.detail = text.trim().slice(0, 500);
    return finish("", true);
  }

  // Picking a time, or saying yes to one.
  if (state.step === "confirm" && saysYes(text) && !readDay(text, today) && !readTimes(text).length) return finish("", true);
  const choice = state.offered ? readChoice(text) : null;
  const picked = choice ? state.offered![choice - 1] : null;
  if (picked) {
    state.slot = picked;
    const lead = capital(sayWhen(new Date(picked), zone, state.lang)) + ".";
    return finish(lead, true);
  }
  const found = await readWhen();
  if (found) return found;
  if (saysNo(text)) return ask("when", say.when);
  if (wantsBooking(heard(text), names, today)) return next();
  return again(state.step === "confirm" && state.slot ? `${say.free(capital(sayWhen(new Date(state.slot), zone, state.lang)))} ${say.confirm}` : say.when);
}
