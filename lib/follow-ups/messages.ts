import { reviewRequest } from "@/lib/marketing/review-request";
import { sayWhen, type Lang } from "@/lib/booking/time";
import { realName } from "@/lib/booking/flow";

const stopLine = (channel: string, lang: Lang) =>
  channel === "sms" ? (lang === "es" ? " Responda STOP para no recibir más." : " Reply STOP to opt out.") : "";
const firstName = (name: string) => realName(name).split(/\s+/)[0] ?? "";

/** Two fixed check-ins. No AI writes them, so they cost nothing and promise nothing. */
export function estimateCheckIn({ business, name, lang, round, channel }: { business: string; name: string; lang: Lang; round: number; channel: string }) {
  const who = firstName(name);
  const text = lang === "es"
    ? round === 0
      ? `Hola${who ? ` ${who}` : ""}, le escribe ${business}. ¿Pudo ver el presupuesto? Si tiene preguntas, responda aquí.`
      : `Hola${who ? ` ${who}` : ""}, es ${business} de nuevo. ¿Quiere seguir adelante con el presupuesto? Si no es el momento, no hay problema.`
    : round === 0
      ? `Hi${who ? ` ${who}` : ""}, this is ${business}. Did you get a chance to look at the estimate? Reply here with any questions.`
      : `Hi${who ? ` ${who}` : ""}, ${business} again. Would you like to go ahead with the estimate? If now is not the time, no problem.`;
  return text + stopLine(channel, lang);
}

export const reviewAsk = ({ link, name, lang, channel }: { link: string; name: string; lang: Lang; channel: string }) =>
  reviewRequest({ link, name: firstName(name), spanish: lang === "es" }) + stopLine(channel, lang);

export interface DigestNumbers {
  visits: number;
  first_visit: string | null;
  new_customers: number;
  messages: number;
  booked: number;
  to_approve: number;
  waiting: number;
  not_closed: number;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Null on a day with nothing to say. */
export function digestText(numbers: DigestNumbers, zone: string): { title: string; message: string } | null {
  const { visits, first_visit, new_customers, messages, booked, to_approve, waiting, not_closed } = numbers;
  if (!visits && !new_customers && !messages && !booked && !to_approve) return null;
  const today = visits
    ? `Today: ${count(visits, "booking")}${first_visit ? `, first at ${sayWhen(new Date(first_visit), zone, "en").split(" at ")[1]}` : ""}.`
    : "Today: no bookings yet.";
  const yesterday = `Yesterday: ${count(new_customers, "new customer")}, ${count(messages, "message")}, ${count(booked, "new booking")}.`;
  const todo = [
    to_approve && `${count(to_approve, "booking")} to approve`,
    waiting && `${count(waiting, "conversation")} to answer`,
    not_closed && `${count(not_closed, "past booking")} to mark done`,
  ].filter(Boolean).join(", ");
  return { title: visits ? `Good morning. ${count(visits, "booking")} today` : "Good morning. Your day", message: `${today}\n${yesterday}${todo ? `\nWaiting for you: ${todo}.` : ""}` };
}
