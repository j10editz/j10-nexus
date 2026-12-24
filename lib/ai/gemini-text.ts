/** Google retires older models without notice, so the ids live in one place. */
export const GEMINI_PRIMARY_MODEL = "gemini-3.8-flash";
export const GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";

/** Removes customer contact and payment details before text leaves for an AI provider. */
export function redactPii(text: string): string {
  if (!text) return text;
  return text
    // Email addresses
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi, "[email redacted]")
    // Phone numbers (international, formatted, standard 10-digit)
    .replace(/(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, "[phone redacted]")
    // Credit card / payment card numbers (13-19 digits with spaces or hyphens)
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[payment info redacted]")
    // Social Security Numbers (US format)
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[ssn redacted]");
}

type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
};

/** Gemini may split one answer across several parts; reading only the first cuts it off. */
export function geminiText(response: GeminiResponse): string {
  return (response.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("")
    .trim();
}
