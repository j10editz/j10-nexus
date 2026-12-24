const EXACT = /^\/?(human|agent|operator|person|representative|humano|agente|persona|humain|conseiller)\s*[.!?]*$/i;
const PHRASES = [
  /\b(talk|speak|chat)\s+(to|with)\s+(an?\s+|the\s+|your\s+|some\s*)?(real\s+|live\s+|actual\s+)?(human|person|someone|somebody|one|agent|representative|rep|manager|owner|staff|team)\b/i,
  /\b(real|live|actual)\s+(person|human|agent)\b/i,
  /\b(hablar|comunicarme|conectarme)\s+con\s+(una?\s+)?(persona|alguien|humano|agente|encargado|gerente|dueño)/i,
  /\bpersona\s+real\b/i,
  /\bparler\s+(à|a|avec)\s+(une?\s+|quelqu)(personne|humain|agent|conseiller|['’]un)/i,
];

/** Customers ask for a person in their own words. No command is needed. */
export const wantsPerson = (text: string) => EXACT.test(text.trim()) || PHRASES.some((phrase) => phrase.test(text));
