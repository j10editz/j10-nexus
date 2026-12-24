export const LEGAL_VERSION = "2026-12-24";
export const LEGAL_UPDATED = "December 24, 2026";

/** Set NEXT_PUBLIC_SUPPORT_EMAIL to an inbox someone reads. Until then pages link to the founder instead. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "";
export const FOUNDER_LINKEDIN = "https://www.linkedin.com/in/jeefthe-osne-143a9126b/";

/** Stored on the account so there is a record of what the person agreed to. */
export const legalConsentRecord = () => ({
  terms_accepted: true,
  age_confirmed_18: true,
  terms_version: LEGAL_VERSION,
  privacy_version: LEGAL_VERSION,
  terms_accepted_at: new Date().toISOString(),
});
