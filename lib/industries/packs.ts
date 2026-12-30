export interface IndustryPack {
  label: string;
  /** Common services, offered as a starting point. Never priced: only the business knows its prices. */
  services: string[];
  /** What the bot asks before it hands a request to the team. */
  ask: string;
  /** The one question asked before a time is booked. */
  detail?: Record<"en" | "es", string> & { /** The first message may already answer it. */ known?: RegExp };
  /** Other words customers use, and the usual name of that service. Matched in lower case without accents. */
  words?: [RegExp, string][];
  /** Danger comes before booking. Matched in English and Spanish without accents. */
  danger?: { when: RegExp } & Record<"en" | "es", string>;
  /** Limits that matter in this industry. */
  rules: string[];
  /** Told to the owner when they pick this type. */
  notice?: string;
  /** Shown on the homepage. */
  example: { lead: string; reply: string };
}

/** The core stays the same for every business. Anything specific to one industry belongs here. */
export const INDUSTRY_PACKS = {
  general: {
    label: "General business",
    services: [],
    ask: "what they need, and their preferred day and time",
    rules: [],
    example: { lead: "Hi, do you have any openings this week?", reply: "Happy to help. What do you need, and which day and time suit you best?" },
  },
  home_services: {
    label: "Plumbing & HVAC",
    services: ["Service call", "Drain cleaning", "Leak repair", "Water heater", "Heating repair", "AC repair", "Maintenance visit"],
    words: [
      [/\b(desague|drenaje|tuberia tapada)\b/, "drain cleaning"], [/\b(fuga|goteo|gotera)\b/, "leak repair"], [/\b(calentador|boiler)\b/, "water heater"],
      [/\bcalefaccion\b/, "heating repair"], [/\bmantenimiento\b/, "maintenance"],
    ],
    ask: "what is wrong, whether it is urgent, the service address, and their preferred day and time",
    detail: { en: "What is the service address, and what is going on?", es: "¿Cuál es la dirección y qué está pasando?" },
    danger: {
      when: /\b(smell|smells|smelling|leak|leaking|hissing)\b.{0,20}\bgas\b(?! water heater)|\bgas\b(?! water heater).{0,20}\b(leak|leaking|smell|odor)\b|\bcarbon monoxide\b|\bco (alarm|detector)\b|\b(huele|olor|fuga|escape)\b.{0,12}\bgas\b|\bmonoxido\b/,
      en: "If you smell gas or a carbon monoxide alarm is sounding, leave now and do not touch any switch or appliance. From outside, call 911 or your gas company. Then write to us and we will help.",
      es: "Si huele a gas o suena una alarma de monóxido, salga ahora y no toque interruptores ni aparatos. Desde afuera, llame al 911 o a la compañía de gas. Después escríbanos y le ayudamos.",
    },
    rules: [
      "If they smell gas or a carbon monoxide alarm is sounding, that comes before everything else: tell them to leave now without touching switches or appliances, then call 911 or the gas company from outside. Do not ask for booking details.",
      "Never explain how to do gas, electrical or refrigerant repairs.",
    ],
    example: { lead: "Our water heater is leaking. Can someone come today?", reply: "Sorry to hear that. Is the water still running, and what's the service address?" },
  },
  salon: {
    label: "Salon & barber",
    services: ["Haircut", "Beard trim", "Color", "Highlights", "Blowout", "Nails"],
    words: [
      // "Cut and color" is the longer color visit.
      [/\b(cortes?|cortar(me|se|le)?|cut)\b(?!.*\b(color|tinte)\b)/, "haircut"], [/\bbarba\b/, "beard"], [/\b(degradado|desvanecido)\b/, "fade"],
      [/\bninos?\b/, "kids"], [/\b(tinte|tenir(me|se)?)\b/, "color"], [/\bmechas\b/, "highlights"], [/\bmanicur[ae]\b/, "nails"],
    ],
    ask: "which service, which stylist or barber if they have a favorite, and their preferred day and time",
    rules: ["For color, chemical or skin services, a team member confirms the final price and whether a patch test is needed. Do not promise a result."],
    example: { lead: "Can I get a cut and color on Saturday?", reply: "Saturday sounds good. Do you have a favorite stylist, and is morning or afternoon better?" },
  },
  restaurant: {
    label: "Restaurant",
    services: ["Dine-in", "Takeout", "Catering", "Private events"],
    ask: "party size, day and time, and a name for a reservation; or the date, headcount and budget for catering",
    detail: { en: "How many people?", es: "¿Para cuántas personas?", known: /\b(for|of|para) (\d+|two|three|four|five|six|seven|eight|nine|ten|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b/ },
    rules: [
      "Never say any food or drink is safe for an allergy, even if the business information suggests it. Ask them to confirm allergies with the staff directly.",
      "A table or an order is a request until the team confirms it.",
    ],
    example: { lead: "Table for six tomorrow night?", reply: "I can pass that to the team. What time would you like, and what name should it be under?" },
  },
  auto_repair: {
    label: "Auto repair",
    services: ["Diagnostic", "Oil change", "Brakes", "Tires", "Battery", "Inspection"],
    words: [
      [/\baceite\b/, "oil change"], [/\bfrenos?\b/, "brakes"], [/\b(llantas?|gomas?|neumaticos?)\b/, "tires"], [/\bbateria\b/, "battery"], [/\binspeccion\b/, "inspection"],
    ],
    ask: "year, make and model, what the car is doing, whether it still drives, and their preferred drop-off day",
    detail: { en: "What year, make and model is the car, and what is it doing?", es: "¿Qué año, marca y modelo es el auto, y qué le pasa?" },
    rules: [
      "If the brakes or steering are failing, or there is smoke or a fuel smell, tell them not to drive it and offer a team member.",
      "Never diagnose a fault or quote a repair that is not in the price list. The shop confirms after looking at the car.",
    ],
    example: { lead: "My brakes are grinding. Can you look at it?", reply: "Yes, and please don't drive it for now. What year, make and model is it?" },
  },
  clinic: {
    label: "Clinic & dental",
    services: ["New patient visit", "Check-up", "Cleaning", "Consultation", "Follow-up visit"],
    words: [[/\blimpieza\b/, "cleaning"], [/\bconsulta\b/, "consultation"], [/\b(chequeo|revision)\b/, "check up"]],
    ask: "whether they are a new or returning patient, the type of visit, and their preferred day and time",
    detail: { en: "Are you a new or returning patient? Please don't send health details here.", es: "¿Es paciente nuevo o ya ha venido? Por favor, no envíe datos de salud por aquí." },
    danger: {
      when: /\b(chest pain|can'?t breathe|cannot breathe|trouble breathing|overdose|unconscious|heavy bleeding|bleeding (a lot|badly)|suicid\w*|heart attack|stroke|dolor de pecho|no puedo respirar|sangrando mucho|sobredosis|infarto)\b/,
      en: "This may be an emergency. Please call 911 or go to the nearest emergency room now.",
      es: "Esto puede ser una emergencia. Llame al 911 o vaya a la sala de emergencias más cercana ahora.",
    },
    rules: [
      "You only handle scheduling and general office questions. Never give medical or dental advice, a diagnosis or medication guidance.",
      "Never ask for symptoms, medical history, date of birth or insurance numbers. If they share any, do not repeat them; say the office will discuss it by phone or in person.",
      "If it sounds like an emergency, tell them to call 911 or go to the nearest emergency room now. Do not offer an appointment for it.",
    ],
    notice: "For scheduling only. J10 is not HIPAA compliant yet, so do not ask patients to send health or insurance details here.",
    example: { lead: "I need a cleaning. Are you taking new patients?", reply: "Let me set that up with the office. Is this your first visit, and which days work best?" },
  },
  real_estate: {
    label: "Real estate",
    services: ["Buyer consultation", "Seller consultation", "Home valuation", "Property showing", "Rental inquiry"],
    ask: "whether they are buying, selling or renting, the area or listing, budget, timeline, and a good time to talk",
    detail: { en: "Which property or area is it about?", es: "¿De qué propiedad o zona se trata?" },
    rules: [
      "Follow fair housing law: never describe or recommend an area by who lives there, including race, color, religion, sex, national origin, families with children or disability, and never rate its safety or schools. Offer facts about the property and a team member.",
      "Never state a home's value, or give legal, tax or mortgage advice.",
    ],
    example: { lead: "Is the Oak Street house still available?", reply: "I'll have the team confirm. Would you like a showing, and when are you free?" },
  },
} satisfies Record<string, IndustryPack>;

export type IndustryId = keyof typeof INDUSTRY_PACKS;
export const INDUSTRY_OPTIONS = (Object.keys(INDUSTRY_PACKS) as IndustryId[]).map((id) => ({ id, label: INDUSTRY_PACKS[id].label }));

/** Accepts a saved id or label. Anything unknown is a general business. */
export function industryId(value: unknown): IndustryId {
  const text = String(value ?? "").trim().toLowerCase();
  return INDUSTRY_OPTIONS.find(({ id, label }) => id === text || label.toLowerCase() === text)?.id ?? "general";
}

/** The part of the bot's instructions that depends on the type of business. */
export function industryPrompt(value: unknown, booking = false): string {
  const pack: IndustryPack = INDUSTRY_PACKS[industryId(value)];
  return [
    `HOW TO HANDLE REQUESTS (${pack.label}):`,
    `- Before handing a request to the team, find out ${pack.ask}. Ask one or two things at a time and never repeat what they already told you.`,
    booking
      ? "- A separate booking system takes appointments in this chat. When they want one, tell them to write BOOK, or their service with a day and time. To move or cancel one, they write CHANGE. You cannot see the schedule: never say a time is free, booked, moved or canceled."
      : "- You cannot confirm an appointment, order or reservation yourself. Say the team will confirm it.",
    ...pack.rules.map((rule) => `- ${rule}`),
  ].join("\n");
}

/** Turns what an owner typed at signup into a service list. A comma inside a price is kept. */
export function parseServices(text: unknown) {
  return String(text ?? "")
    .split(/\n|;|,(?!\d{3}\b)/)
    .map((name) => name.trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((item) => {
      const [, name, price] = item.match(/^(.+?)[\s:–-]+(\$\s?\d.*)$/) ?? [null, item, ""];
      return { name: name.slice(0, 160), description: "", price: price.slice(0, 80) };
    });
}
