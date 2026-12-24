/** Safe, fixed reasons shown on the login page. Provider text is never passed through. */
export const CALLBACK_REASON_MESSAGES = {
  cancelled: "Sign-in was cancelled. Try again when you're ready.",
  provider_exchange: "Google sign-in isn't set up correctly (code: provider_exchange). Sign in with email, or contact support.",
  account_save: "Your account could not be saved (code: account_save). Please contact support.",
  expired: "This sign-in link expired or was already used. Please try again.",
  session: "Sign-in could not be completed in this browser (code: session). Please try again.",
  unknown: "Sign-in could not be completed (code: unknown). Please try again.",
} as const;

export type CallbackReason = keyof typeof CALLBACK_REASON_MESSAGES;

export function classifyCallbackError(error?: string | null, code?: string | null, description?: string | null): CallbackReason {
  const text = `${error ?? ""} ${code ?? ""} ${description ?? ""}`.toLowerCase();
  if (text.includes("exchange external code")) return "provider_exchange";
  if (text.includes("database error")) return "account_save";
  if (/expired|bad_oauth_state|flow_state|invalid state/.test(text)) return "expired";
  if (text.includes("access_denied")) return "cancelled";
  return "unknown";
}

export function callbackReasonMessage(reason?: string | null): string {
  return Object.hasOwn(CALLBACK_REASON_MESSAGES, reason ?? "")
    ? CALLBACK_REASON_MESSAGES[reason as CallbackReason]
    : CALLBACK_REASON_MESSAGES.unknown;
}
