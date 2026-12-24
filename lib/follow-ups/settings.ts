import { normalizeReviewLink } from "@/lib/marketing/review-request";

export interface FollowUpSettings {
  /** Ask for a review after a finished booking. Works only with a review link. */
  reviews: boolean;
  reviewLink: string;
  /** The owner's morning summary. */
  digest: boolean;
}

export function followUpSettings(saved: unknown): FollowUpSettings {
  const raw = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const reviewLink = typeof raw.reviewLink === "string" ? normalizeReviewLink(raw.reviewLink) ?? "" : "";
  return { reviews: raw.reviews === true && Boolean(reviewLink), reviewLink, digest: raw.digest !== false };
}
