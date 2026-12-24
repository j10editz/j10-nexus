import { FOUNDING_SEATS, CONVERSATIONS_PER_MONTH, SMS_SEGMENTS_PER_MONTH, OFFERS } from "@/lib/billing/offer-prices";

const { founding, standard } = OFFERS;

export const FOUNDER_ANSWER = "Jeefthe Richeder Osne is the founder and CEO of J10 NEXUS. That's my boss!";
export const SAFETY_ANSWER = "Each business only sees its own data. Saved connection keys are encrypted, and Stripe handles card payments, so J10 never stores card numbers.";
export const asksFounder = (q: string) => /\b(ceo|founders?|founded|jeefthe|your boss)\b|who('?s| is| are)? ?(the )?(owns?|owner|made|built|created|behind)\b/i.test(q);
export const asksSafety = (q: string) => /\b(safe|secure|security|privacy|private|encrypted|hacked)\b/i.test(q);

export function answerPublicQuestion(question: string): string {
  const q = question.toLowerCase();
  if (/password|secret|token|api key|delete my|rotate/.test(q)) return "I cannot access accounts or change credentials. Please use your authenticated account settings. Never share passwords or API keys here.";
  if (asksFounder(q)) return FOUNDER_ANSWER;
  if (asksSafety(q)) return SAFETY_ANSWER;
  if (/price|pricing|cost|plan|setup fee|how much/.test(q)) return `One plan. The first ${FOUNDING_SEATS} clients pay $${founding.setup} for setup and $${founding.monthly}/month. After that it is $${standard.setup} and $${standard.monthly}/month. It includes ${CONVERSATIONS_PER_MONTH} AI conversations and ${SMS_SEGMENTS_PER_MONTH} text segments a month, with no contract. Provider usage fees, such as texting, are separate.`;
  if (/missed|call|voice|phone/.test(q)) return "Missed-call text-back is being rolled out with our founding clients, so it is not live for everyone yet. J10 does not answer phone calls with a voice. Today it answers messages on connected channels.";
  if (/review/.test(q)) return "Google review requests are being rolled out with our founding clients. J10 will help you ask every customer the same way, happy or not.";
  if (/plumb|hvac|heating|cooling|trade|salon|barber|restaurant|auto (repair|shop)|mechanic|clinic|dentist|dental|real estate|(my|of|every|any) business|industr/.test(q)) return "J10 works for any local business. You pick your type at setup: plumbing and HVAC, salon or barber, restaurant, auto repair, clinic or dental (scheduling only), real estate, or general. It answers from the services, prices and rules you approve, and hands anything it does not know to you.";
  if (/trial|72|free/.test(q)) return "Your 72-hour free trial starts after you complete and approve Outcome Onboarding, not simply when you create an account.";
  if (/sign|account|google|apple|register/.test(q)) return "Use Start Free to create your account, or Sign in if you already have one. Google sign-in is available when enabled for the current environment. Apple sign-in is not currently offered.";
  if (/whatsapp|telegram|instagram|channel|connect|messenger/.test(q)) return "WhatsApp and Telegram have connection flows. Check J10 Connections in your workspace for your actual connection status. I cannot confirm that another channel is available for your account.";
  if (/book|appointment|deposit|payment/.test(q)) return "J10 asks for the details and a good time, then hands the request to you to confirm. The conversation on this page is an example: it does not create a real appointment or payment.";
  return "I can help with pricing, setup, the 72-hour trial, missed calls and connections. Choose a topic below, or visit Contact for a question I cannot answer. This is an automated FAQ assistant; it cannot access your workspace.";
}
