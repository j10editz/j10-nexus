/** The one plan on sale. The first five clients get the founding price and keep it. */
export const FOUNDING_SEATS = 5;
/** What the plan includes. A conversation is one customer on one day, however many replies it takes. */
export const CONVERSATIONS_PER_MONTH = 200;
export const SMS_SEGMENTS_PER_MONTH = 500;
/** Not sold and not shown: a stop for a runaway bot, far above what the plan includes. */
export const MESSAGES_PER_MONTH = 5000;

export type OfferId = "founding" | "standard";

export interface Offer {
  id: OfferId;
  setup: number;
  monthly: number;
  setupKey: string;
  monthlyKey: string;
}

export const OFFERS: Record<OfferId, Offer> = {
  founding: { id: "founding", setup: 199, monthly: 99, setupKey: "j10_frontdesk_setup_199", monthlyKey: "j10_frontdesk_monthly_99" },
  standard: { id: "standard", setup: 299, monthly: 149, setupKey: "j10_frontdesk_setup_299", monthlyKey: "j10_frontdesk_monthly_149" },
};

export function isFrontDeskPriceKey(key: string) {
  return Object.values(OFFERS).some((offer) => offer.monthlyKey === key.trim().toLowerCase());
}
