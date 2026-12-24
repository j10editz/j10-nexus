import { addDays, weekday, ymd, type Lang } from "./time";

/** Lower case, without accents, so "mañana" and "manana" read the same. */
export const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`]/g, "'").trim();

const SPANISH = /[¿¡ñ]|\b(hola|quiero|quisiera|necesito|cita|turno|reserva|reservar|reservacion|agendar|manana|hoy|por favor|gracias|para el|lunes|martes|miercoles|jueves|viernes|sabado|domingo|cuando|puedo|tienen|tiene|cancelar|cambiar|una)\b/;
export const languageOf = (text: string): Lang => (/[¿¡ñ]/i.test(text) || SPANISH.test(plain(text)) ? "es" : "en");

const DAYS = [
  /\b(sunday|sun|domingo)\b/, /\b(monday|mon|lunes)\b/, /\b(tuesday|tues?|martes)\b/, /\b(wednesday|wed|miercoles)\b/,
  /\b(thursday|thur?s?|jueves)\b/, /\b(friday|fri|viernes)\b/, /\b(saturday|sat|sabado)\b/,
];
const MONTHS = ["jan(?:uary)?|ene(?:ro)?", "feb(?:ruary)?|febrero", "mar(?:ch)?|marzo", "apr(?:il)?|abr(?:il)?", "may|mayo", "june?|junio", "july?|julio", "aug(?:ust)?|ago(?:sto)?", "sept?(?:ember)?|septiembre", "oct(?:ober)?|octubre", "nov(?:ember)?|noviembre", "dec(?:ember)?|dic(?:iembre)?"];

function realDay(year: number, month: number, day: number) {
  const text = ymd(year, month, day);
  const date = new Date(`${text}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : null;
}
/** The next time this month and day come around. */
function coming(today: string, month: number, day: number) {
  const year = Number(today.slice(0, 4));
  const date = realDay(year, month, day);
  return date && date < today ? realDay(year + 1, month, day) : date;
}

/** The calendar day a customer means, counted from today at the business. */
export function readDay(message: string, today: string): string | null {
  const text = plain(message);
  if (/\b(day after tomorrow|pasado manana)\b/.test(text)) return addDays(today, 2);
  if (/\b(today|tonight|hoy|esta (tarde|noche|manana)|this (morning|afternoon|evening))\b/.test(text)) return today;
  // "por la mañana" is a part of the day; "mañana" alone is tomorrow.
  if (/\b(tomorrow|tmrw|tomorow|tommorow|manana)\b/.test(text.replace(/\b(por|en|de) la manana\b/g, ""))) return addDays(today, 1);

  for (const [index, month] of MONTHS.entries()) {
    const found = text.match(new RegExp(`\\b(?:${month})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`)) ?? text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of| de)? (?:${month})\\b`));
    if (found) return coming(today, index + 1, Number(found[1]));
  }
  const iso = text.match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return realDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const slash = text.match(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(?:20)?(\d\d))?(?![\d/])/);
  if (slash) {
    const [a, b] = [Number(slash[1]), Number(slash[2])];
    const [month, day] = a > 12 ? [b, a] : [a, b];
    return slash[3] ? realDay(2000 + Number(slash[3]), month, day) : coming(today, month, day);
  }

  const wanted = DAYS.findIndex((day) => day.test(text));
  if (wanted >= 0) {
    const ahead = (wanted - weekday(today) + 7) % 7;
    if (!/\b(next|proxim[oa]|que viene)\b/.test(text)) return addDays(today, ahead);
    // "Next Friday" is the one in the week that starts next Monday.
    const nextMonday = 7 - ((weekday(today) + 6) % 7);
    return addDays(today, nextMonday + ((wanted + 6) % 7));
  }
  if (/\b(next week|proxima semana|semana que viene)\b/.test(text)) return addDays(today, 7 - ((weekday(today) + 6) % 7));

  const ordinal = text.match(/\b(?:the|el) (\d{1,2})(?:st|nd|rd|th)?\b(?! (?:am|pm|o'?clock))/);
  if (ordinal) {
    const [year, month] = today.split("-").map(Number);
    const here = realDay(year, month, Number(ordinal[1]));
    if (here && here >= today) return here;
    return month === 12 ? realDay(year + 1, 1, Number(ordinal[1])) : realDay(year, month + 1, Number(ordinal[1]));
  }
  return null;
}

/** Times the customer may mean, in minutes after midnight. "At 3" can be 3 AM or 3 PM: the opening hours decide. */
export function readTimes(message: string): number[] {
  const text = plain(message).replace(/\b([ap])\.? ?m\b\.?/g, "$1m");
  if (/\b(noon|midday|mediodia)\b/.test(text)) return [720];
  const spoken = /\b(de|por|en) la (tarde|noche)\b|\b(in the )?(afternoon|evening|tonight)\b/.test(text) ? "pm" : /\b(de|por|en) la manana\b|\bmorning\b/.test(text) ? "am" : "";
  const found =
    text.match(/\b(\d{1,2})(?:[:.h](\d{2}))? ?(am|pm)\b/) ??
    text.match(/\b(\d{1,2})[:h](\d{2})\b()/) ??
    text.match(/\b(?:at|around|a las?|sobre las?|after|before|by|despues de las?|antes de las?) (\d{1,2})\b(?![/\d-])()()/) ??
    text.match(/\b(\d{1,2})()() (?:o'?clock|de la (?:tarde|noche|manana))\b/);
  if (!found) return [];
  const hour = Number(found[1]);
  const minute = Number(found[2] || 0);
  const half = found[3] || spoken;
  if (hour > 23 || minute > 59) return [];
  if (hour > 12 || hour === 0) return [hour * 60 + minute];
  const am = (hour % 12) * 60 + minute;
  return half === "pm" ? [am + 720] : half === "am" ? [am] : [am, am + 720];
}

/** Morning, afternoon or evening, and "after 3" or "before 11". */
export function readWindow(message: string): ((minutes: number) => boolean) | null {
  const text = plain(message);
  const times = readTimes(message);
  if (times.length && /\b(after|later than|despues de)\b/.test(text)) {
    const from = Math.max(...times.filter((time) => time < 1200));
    return (minutes) => minutes >= from;
  }
  if (times.length && /\b(before|by|antes de)\b/.test(text)) {
    const to = times.find((time) => time > 480) ?? times[0];
    return (minutes) => minutes < to;
  }
  if (/\b(morning|(por|en|de) la manana)\b/.test(text)) return (minutes) => minutes < 720;
  if (/\b(afternoon|(por|en|de|esta) (la )?tarde)\b/.test(text)) return (minutes) => minutes >= 720 && minutes < 1020;
  if (/\b(evening|tonight|night|(por|en|de|esta) (la )?noche)\b/.test(text)) return (minutes) => minutes >= 1020;
  return null;
}

const ORDER = [/^(the )?(first|1st)( one)?$|^(el |la )?primer[oa]?$/, /^(the )?(second|2nd)( one)?$|^(el |la )?segund[oa]$/, /^(the )?(third|3rd)( one)?$|^(el |la )?tercer[oa]?$/, /^(the )?(fourth|4th|last)( one)?$|^(el |la )?(cuart[oa]|ultim[oa])$/];
/** The number picked from a list, starting at 1. */
export function readChoice(message: string): number | null {
  const text = plain(message).replace(/[.!)#]/g, "").trim();
  const number = text.match(/^(?:number |option |opcion |numero )?(\d{1,2})(?: please| por favor)?$/);
  if (number) return Number(number[1]);
  const index = ORDER.findIndex((word) => word.test(text));
  return index >= 0 ? index + 1 : null;
}

const YES = /^(yes|yeah|yep|yup|ye|y|sure|ok|okay|perfect|great|confirm|confirmed|correct|sounds good|works|that works|please do|book it|do it|si|claro|dale|perfecto|vale|de acuerdo|confirmo|correcto|oui)\b/;
const NO = /^(no|nope|nah|not that|neither|none|ninguno|ninguna)\b/;
export const saysYes = (message: string) => YES.test(plain(message));
export const saysNo = (message: string) => NO.test(plain(message));

const QUIT = /^(never ?mind|forget it|forget about it|cancel|cancel (it|that|this)|stop it|no thanks?|no thank you|not now|olvidalo|dejalo|no gracias|cancela(r|lo)?|ya no)\b/;
export const givesUp = (message: string) => QUIT.test(plain(message));

const NOT_A_VISIT = /\b(orders?|subscription|membership|plan|payment|refund|delivery|pedido|suscripcion|membresia|pago)\b/;
const VISIT = "(appointment|appt|apt|booking|reservation|visit|slot|time|cita|turno|reserva|reservacion|hora)";
export function wantsChange(message: string): "cancel" | "move" | "change" | null {
  const text = plain(message);
  if (NOT_A_VISIT.test(text)) return null;
  if (/^(change|cambiar)[.!]?$/.test(text)) return "change";
  if (new RegExp(`\\b(reschedule|reprogramar|reagendar)\\b|\\b(move|change|switch|push|cambiar|mover)\\b.{0,25}\\b${VISIT}\\b`).test(text)) return "move";
  if (/^(please )?(cancel|cancelar|cancela|cancelo)( (it|please|por favor))?[.!]?$/.test(text) || new RegExp(`\\b(cancel|cancelar|cancela|cancelen)\\b.{0,25}\\b${VISIT}\\b`).test(text)) return "cancel";
  return null;
}

const PRICE = /\b(how much|price|prices|cost|costs|fee|fees|charge|cuanto|cuesta|precio|precios|vale)\b/;
const BOOK = [
  /^(book|booking|appointment|reservation|schedule|reserve|availability|cita|reservar|reserva|agendar|turno)[.!?]?$/,
  /^(please |i want to |i'd like to |can i |can you |could you |quiero |quisiera )?(book|schedule|reserve|agendar|reservar) \w/,
  /\b(book|schedule|reserve|make|set up|get|need|want|like|have|request)\b.{0,30}\b(appointment|appt|reservation|booking|consultation|estimate visit|showing|slot|table)\b/,
  /\b(book|schedule|reserve) (a|an|my|me|the|for|it|in|with|on|something|tomorrow|today|this|next)\b/,
  /\btable for\b/,
  /\b(can|could|is|are) (someone|somebody|anyone|anybody|you|a tech|a technician)\b.{0,20}\b(come|stop by|fit me in|see me|squeeze me in)\b/,
  /\bcome (out|over|by)\b/,
  /\b(any|have|next|got) (openings?|availability|appointments?|free (time|slot)s?|available (time|slot)s?|opening)\b/,
  /\bwalk ?-?in\b.{0,10}\b(today|tomorrow)\b/,
  /\b(quiero|quisiera|necesito|puedo|hacer|sacar|pedir|tienen|hay|me gustaria)\b.{0,30}\b(citas?|turnos?|reserva|reservar|reservacion|agendar|disponib\w+|mesa)\b/,
  /\b(agendar|reservar) (una?|para|el|mi)\b/,
];
/** The customer clearly wants a time. Questions about price or hours stay with the normal answer. */
export function wantsBooking(message: string, services: string[], today: string) {
  const text = plain(message);
  if (PRICE.test(text) || wantsChange(message)) return false;
  if (BOOK.some((phrase) => phrase.test(text))) return true;
  const asks = /\b(can i|could i|may i|i need|i'd like|i would like|i want|do you have|puedo|necesito|quiero|quisiera|is there|available|disponible)\b/.test(text);
  return asks && Boolean(readDay(message, today) || readTimes(message).length) && Boolean(matchService(message, services));
}

const words = (text: string) => plain(text).split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !["and", "the", "for", "con", "del", "service", "servicio", "visit"].includes(word));
/** The service whose name appears best in the message. */
export function matchService(message: string, services: string[]): string | null {
  const said = new Set(words(message).flatMap((word) => [word, word.replace(/(es|s)$/, "")]));
  let best: string | null = null;
  let top = 0;
  for (const name of services) {
    const parts = words(name);
    if (!parts.length) continue;
    const score = parts.filter((part) => said.has(part) || said.has(part.replace(/(es|s)$/, ""))).length / parts.length;
    if (score > top || (score === top && best && score > 0 && name.length > best.length)) [best, top] = [name, score];
  }
  return top >= 0.5 ? best : null;
}
