import { languageOf, plain, readDay, readTimes } from "@/lib/booking/understand";
import type { Lang } from "@/lib/booking/time";

interface Facts {
  business_hours?: string;
  services?: { name: string; price?: string; duration?: string }[];
  faqs?: { question: string; answer: string }[];
}

const HOURS = [
  /^(what are|what's|whats|what is|tell me|can you tell me|do you have)?\s*(your|the)?\s*(business |opening |open |store |shop |office )?hours( of operation)?( please)?$/,
  /^(what time|when|what hours|what days) (do|are) you (guys )?(open|close|open and close|opened)$/,
  /^(cual es |cuales son |me da |que )?(el |su |sus |los )?horarios?( de atencion)?( tienen)?( por favor)?$/,
  /^(a que hora|cuando|que dias) (abren|cierran|abren y cierran|estan abiertos)$/,
];
const OFFER = [
  /^(what|which) (services|service|kind of services|types of services) (do|can) you (guys )?(offer|do|have|provide)$/,
  /^what do you (guys )?(offer|do)$/, /^what are your services$/, /^(your )?services$/,
  /^(que|cuales) servicios (ofrecen|tienen|hacen)$/, /^que (ofrecen|hacen)$/, /^(sus |los )?servicios$/,
];
const PRICE = /\b(how much|price|prices|cost|costs|charge|cuanto|cuesta|cuestan|precio|precios|vale)\b/;
const PRICES = /^((what are |what's |whats )?(your |the )?(prices|price list|pricing|rates)|how much do you charge|(cuales son )?(sus |los )?precios|cuanto cobran)$/;
/** Words that change nothing about which service is meant. */
const FILLER = new Set("how much is are the a an your you do does would will it for of to get what what's whats price prices cost costs charge hi hello hey please thanks thank me i need want know tell can guys one just and hola cuanto cuesta cuestan vale el la los las un una de su sus precio precios es son por para favor gracias quiero saber me cobran que cual buenos buenas dias tardes".split(" "));

const clean = (text: string) => plain(text).replace(/[?!.,;:¿¡]+/g, " ").replace(/\s+/g, " ").trim();
const stem = (word: string) => word.replace(/(es|s)$/, "");
const content = (text: string) => clean(text).split(" ").filter((word) => word && !FILLER.has(word)).map(stem);
const greeting = /^(hi|hello|hey|hola|good (morning|afternoon|evening)|buenos dias|buenas( tardes| noches)?)\s+/;

const line = (service: { name: string; price?: string; duration?: string }) =>
  `${service.name}: ${service.price}${service.duration?.trim() ? ` (${service.duration.trim()})` : ""}`;
const BOOK: Record<Lang, string> = { en: " To pick a time, reply BOOK.", es: " Para elegir una hora, responda RESERVAR." };

/**
 * Answers the plain questions straight from what the owner typed: hours, prices, services and saved questions.
 * Costs nothing and cannot invent. Null when the message asks anything more, and the AI answers instead.
 */
export function readyAnswer(message: string, facts: Facts, takesBookings = false): string | null {
  const text = clean(message).replace(greeting, "");
  if (!text || text.split(" ").length > 14) return null;
  const lang = languageOf(message) === "es" || /\b(cuanto|cuesta|precios?|horarios?|servicios|abren|cierran|ofrecen|hacen)\b/.test(text) ? "es" : "en";
  const book = takesBookings ? BOOK[lang] : "";

  const words = content(message);
  for (const { question, answer } of facts.faqs ?? []) {
    const known = content(question);
    const same = clean(question) === clean(message) || (known.length > 1 && known.length === words.length && known.every((word) => words.includes(word)));
    if (same && answer.trim()) return answer.trim();
  }

  const hours = facts.business_hours?.trim();
  if (hours && HOURS.some((phrase) => phrase.test(text))) return `${lang === "es" ? "Nuestro horario" : "Our hours"}: ${hours}.`.replace(/\.\.$/, ".") + book;

  const services = (facts.services ?? []).filter((service) => service.name?.trim());
  const priced = services.filter((service) => service.price?.trim());
  const list = (items: typeof services) => items.map((service) => `• ${service.price?.trim() ? line(service) : service.name}`).join("\n");
  if (services.length && services.length <= 12 && OFFER.some((phrase) => phrase.test(text))) {
    return `${lang === "es" ? "Ofrecemos" : "We offer"}:\n${list(services)}${book && `\n${book.trim()}`}`;
  }
  if (priced.length && priced.length === services.length && priced.length <= 12 && PRICES.test(text)) {
    return `${lang === "es" ? "Nuestros precios" : "Our prices"}:\n${list(priced)}${book && `\n${book.trim()}`}`;
  }
  // A day, a time or an extra word means the question is about more than the price list.
  if (PRICE.test(text) && words.length && !readDay(message, "2026-01-01") && !readTimes(message).length) {
    const found = services.filter((service) => words.every((word) => content(service.name).includes(word)));
    const exact = found.filter((service) => content(service.name).length === words.length);
    const wanted = exact.length ? exact : found;
    if (wanted.length && wanted.length <= 4 && wanted.every((service) => service.price?.trim())) {
      return wanted.length === 1 ? `${line(wanted[0])}.${book}` : `${list(wanted)}${book && `\n${book.trim()}`}`;
    }
  }
  return null;
}
