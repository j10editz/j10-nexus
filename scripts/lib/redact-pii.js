/** Same rules as redactPii in lib/ai/telegram-assistant.ts, for the plain Node scripts. */
exports.redactPii = (text) =>
  String(text || '')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, '[email redacted]')
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, '[payment info redacted]')
    .replace(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, '[phone redacted]')
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[ssn redacted]');
