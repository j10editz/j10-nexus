import { CONVERSATIONS_PER_MONTH, SMS_SEGMENTS_PER_MONTH } from "@/lib/billing/offer-prices";
import { asksFounder, asksSafety, FOUNDER_ANSWER, SAFETY_ANSWER } from "@/lib/marketing/public-faq";

/** What J10 knows about the signed-in business. Every number comes from its own records. */
export interface AssistantSnapshot {
  channels: string[];
  hasServices: boolean;
  hasHours: boolean;
  waiting: number;
  newLeads: number;
  upcoming: { title: string; at: string }[];
  /** Null for an older plan, or when it could not be counted. */
  usage: { conversations: number; smsSegments: number } | null;
}

export interface AssistantReply {
  text: string;
  link?: { label: string; href: string };
}

const many = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

const links = {
  bot: { label: "Open AI Receptionist", href: "/dashboard/bot-setup" },
  connections: { label: "Open Connections", href: "/dashboard/connections" },
  inbox: { label: "Open Inbox", href: "/dashboard/inbox" },
  booking: { label: "Open Booking", href: "/dashboard/booking" },
  leads: { label: "Open Lead Center", href: "/dashboard/crm" },
  billing: { label: "Open Billing", href: "/dashboard/settings/billing" },
  reviews: { label: "Open Reviews", href: "/dashboard/reviews" },
  knowledge: { label: "Open Knowledge", href: "/dashboard/knowledge" },
};

export function setupSteps(data: AssistantSnapshot) {
  return [
    { id: "services", label: "Add your services and prices", done: data.hasServices, href: "/dashboard/bot-setup?tab=simulator" },
    { id: "hours", label: "Add your business hours", done: data.hasHours, href: "/dashboard/bot-setup?tab=simulator" },
    { id: "channel", label: "Connect website chat, texts, WhatsApp or Telegram", done: data.channels.length > 0, href: "/dashboard/connections" },
  ];
}

/** The one thing J10 asks about next, most useful first. */
export function nextQuestion(data: AssistantSnapshot): AssistantReply | null {
  if (data.waiting > 0) {
    return { text: `${many(data.waiting, "conversation")} ${data.waiting === 1 ? "has" : "have"} unread messages. Shall we look?`, link: links.inbox };
  }
  if (!data.hasServices) return { text: "What services do you offer, and what do they cost? I can't tell customers until I know.", link: links.bot };
  if (!data.hasHours) return { text: "When are you open? Customers ask me all the time.", link: links.bot };
  if (!data.channels.length) return { text: "Where do your customers write to you? Connect one place and I can start answering.", link: links.connections };
  return null;
}

/** Answers from the business's own records or fixed help. Null means neither covers it. */
export function answerFromRecords(question: string, data: AssistantSnapshot, timeZone = "UTC"): AssistantReply | null {
  const q = question.toLowerCase();
  const when = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

  if (/password|api key|secret|token/.test(q)) {
    return { text: "Never paste passwords or keys in a chat, not even this one. Add them in Connections, where they are encrypted.", link: links.connections };
  }
  if (asksFounder(q)) return { text: FOUNDER_ANSWER };
  if (asksSafety(q)) return { text: SAFETY_ANSWER };
  // "How do I…" needs an explanation, not a count.
  const howTo = /^(how (do|can|to|does)|can i|where)/.test(q.trim());
  if (/set.?up|get(ting)? started|what.?s next|what next|what should i do/.test(q)) {
    const left = setupSteps(data).filter((step) => !step.done);
    return left.length
      ? { text: `Still to do: ${left.map((step) => step.label.toLowerCase()).join(", ")}.`, link: { label: "Do the next one", href: left[0].href } }
      : { text: "Setup is complete. Send your bot a test message to see it answer.", link: links.bot };
  }
  if (!howTo && /unread|waiting|reply|replies|inbox|unanswered/.test(q)) {
    return { text: data.waiting ? `${many(data.waiting, "conversation")} ${data.waiting === 1 ? "has" : "have"} unread messages.` : "No unread conversations right now.", link: links.inbox };
  }
  if (!howTo && /lead|new (customer|contact)|customers/.test(q)) {
    return { text: `${many(data.newLeads, "new contact")} in the last 7 days.`, link: links.leads };
  }
  if (!howTo && /book|appointment|job|schedule|calendar|today|tomorrow/.test(q)) {
    return {
      text: data.upcoming.length ? `Coming up:\n${data.upcoming.map((item) => `${when(item.at)}: ${item.title}`).join("\n")}` : "Nothing is booked yet.",
      link: links.booking,
    };
  }
  if (/estimate|quote|follow.?up/.test(q)) return { text: "Open the customer in your Inbox and press \"I sent an estimate\" in the details. J10 checks in after 2 and 5 days and stops when they answer.", link: links.inbox };
  if (/review/.test(q)) return { text: "Save your Google review link in Reviews and switch on automatic requests. J10 asks each customer once, after you mark the visit done.", link: links.reviews };
  if (/missed.?call|text.?back/.test(q)) return { text: "J10 texts back callers you missed once your text number is active. The number is included and we set it up for you. Switch it on or off in AI Receptionist, Booking.", link: links.bot };
  if (/remind/.test(q)) return { text: "J10 reminds customers a day and two hours before a booking made in a chat. Switch it on in AI Receptionist, Booking.", link: links.bot };
  if (!howTo && /plan|billing|usage|limit|messages.*(left|used)/.test(q)) {
    return {
      text: data.usage
        ? `This period you have used ${data.usage.conversations} of ${CONVERSATIONS_PER_MONTH} AI conversations and ${data.usage.smsSegments} of ${SMS_SEGMENTS_PER_MONTH} text segments.`
        : "Your plan and what you have used are in Billing.",
      link: links.billing,
    };
  }
  if (/connect|telegram|whatsapp|sms|twilio|channel/.test(q)) {
    return {
      text: data.channels.length ? `Connected: ${data.channels.join(", ")}.` : "Nothing is connected yet. Telegram is the quickest one to start with.",
      link: links.connections,
    };
  }
  if (/knowledge|faq|teach|services|hours/.test(q)) return { text: "I only answer from what you approve. Add services and hours in AI Receptionist, and longer documents in Knowledge.", link: links.bot };
  return null;
}

export const PRODUCT_GUIDE = `You are J10, the friendly helper inside the J10 NEXUS dashboard. J10 works for any local business: home services, salons, restaurants, auto repair, clinics, real estate and more.
Answer in at most three short, plain sentences. No emojis and no markdown.
What exists: Inbox (website chat, SMS, WhatsApp, Telegram, take over from the AI any time), Lead Center (contacts), Booking (schedule), AI Receptionist (business details, services, prices, hours, test chat), Connections, Knowledge, Reviews (automatic request once after a booking is marked done, QR code), estimate check-ins from the Inbox after 2 and 5 days, booking reminders, a morning summary in Notifications, Settings and Billing.
Founder and CEO of J10 NEXUS: Jeefthe Richeder Osne.
Not live yet: voice calls. Missed-call text-back and texting need the text number that is included in the plan: the J10 team sets it up, and carriers must approve it first, which can take days or weeks.
You cannot change anything, and you cannot see customer records in this answer. If you are not sure, say so and suggest the Contact page. Never invent a feature, a number or a result.`;
