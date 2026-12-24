const GOOGLE_HOSTS = /(^|\.)(google\.[a-z]{2,3}(\.[a-z]{2})?|g\.page|goo\.gl)$/i;

/** Returns the link only if it is a secure Google address. */
export function normalizeReviewLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && GOOGLE_HOSTS.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The same neutral text for every customer: no reward, and no asking only happy ones. */
export function reviewRequest({ link, name, spanish }: { link: string; name?: string; spanish?: boolean }) {
  const who = name?.trim();
  return spanish
    ? `Hola${who ? ` ${who}` : ""}, gracias por confiar en nosotros. ¿Nos dejaría una reseña honesta? Toma un minuto: ${link}`
    : `Hi${who ? ` ${who}` : ""}, thanks for having us out. Would you leave us an honest review? It takes a minute: ${link}`;
}
