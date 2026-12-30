import { describe, expect, it } from "vitest";
import { bookingTurn, type BookingDesk, type BookingRequest, type BookingState } from "@/lib/booking/flow";
import { bookingSettings, serviceMinutes, stripeLink } from "@/lib/booking/settings";
import { busiest, freeSlots, isFree, type Busy } from "@/lib/booking/slots";
import { momentOf, sayWhen } from "@/lib/booking/time";

const zone = "America/New_York";
// Wednesday, 10:00 AM in New York
const now = new Date("2026-12-30T15:00:00Z");
const settings = bookingSettings({ enabled: true });

/** A customer talking to the bot. Keeps the state the way the inbox thread does. */
function customer(options: { busy?: Busy[]; name?: string; industry?: string; services?: { name: string; duration?: string }[]; full?: number; upcoming?: Awaited<ReturnType<BookingDesk["upcoming"]>>; pending?: boolean; depositLink?: string } = {}) {
  let state: BookingState | null = null;
  let full = options.full ?? 0;
  const booked: BookingRequest[] = [];
  const canceled: string[] = [];
  const desk: BookingDesk = {
    busy: async () => options.busy ?? [],
    reserve: async (request) => {
      if (full-- > 0) return "full";
      booked.push(request);
      return options.pending ? "pending" : "booked";
    },
    upcoming: async () => options.upcoming ?? [],
    cancel: async (id) => { canceled.push(id); return true; },
  };
  return {
    booked, canceled,
    get state() { return state; },
    async say(text: string) {
      const result = await bookingTurn({
        text, state, settings: { ...settings, depositLink: options.depositLink ?? "" }, zone, now, desk, industry: options.industry ?? "general", contactName: options.name ?? "Maria Lopez",
        services: options.services ?? [{ name: "Haircut", duration: "30 min" }, { name: "Color", duration: "2 hours" }],
      });
      if (result) state = result.state;
      return result?.reply ?? null;
    },
  };
}

describe("opening hours", () => {
  it("offers only times inside the hours, after the notice, on open days", () => {
    const calendar = { settings, zone, now, busy: [] };
    const today = freeSlots(calendar, "2026-12-30", 60).map((at) => sayWhen(at, zone, "en"));
    expect(today[0]).toContain("12:00 PM");
    expect(today.at(-1)).toContain("4:00 PM");
    expect(freeSlots(calendar, "2027-01-02", 60)).toEqual([]);
    expect(freeSlots({ ...calendar, settings: bookingSettings({ enabled: true, daysOff: ["2026-12-31"] }) }, "2026-12-31", 60)).toEqual([]);
    expect(isFree(calendar, new Date("2027-06-01T15:00:00Z"), 60)).toBe(false);
  });

  it("stays right when the clocks change", () => {
    expect(momentOf("2027-03-14", 150, zone)).toBeNull();
    expect(momentOf("2027-03-14", 540, zone)!.toISOString()).toBe("2027-03-14T13:00:00.000Z");
    expect(momentOf("2027-03-13", 540, zone)!.toISOString()).toBe("2027-03-13T14:00:00.000Z");
    expect(momentOf("2026-11-01", 540, zone)!.toISOString()).toBe("2026-11-01T14:00:00.000Z");
  });

  it("counts customers served at the same moment, not everyone in the window", () => {
    const hour = 3_600_000;
    const two = [{ start: 0, end: hour }, { start: hour, end: 2 * hour }];
    expect(busiest(two, 0, 2 * hour)).toBe(1);
    expect(busiest([...two, { start: 0, end: 2 * hour }], 0, 2 * hour)).toBe(2);
    expect(busiest([{ start: 0, end: 99 * hour, all: true }], hour, 2 * hour)).toBe(Infinity);
    expect(busiest(two, 2 * hour, 3 * hour)).toBe(0);
  });

  it("repairs damaged settings instead of opening a wrong time", () => {
    const fixed = bookingSettings({ enabled: "yes", capacity: -4, noticeMinutes: null, hours: [[[900, 600]], [["9", 17]], [], [], [], [], []], daysOff: ["2027-02-31", 5] });
    expect(fixed).toMatchObject({ enabled: false, capacity: 1, noticeMinutes: 120, daysOff: [] });
    expect(fixed.hours.flat()).toEqual([]);
    expect(bookingSettings(null).hours).toHaveLength(7);
  });

  it.each([["45 min", 45], ["1.5 hours", 90], ["1h30", 90], ["2 horas", 120], ["1 hour 15 minutes", 75], ["", 60], ["same day", 60]])("reads a length of %s", (text, minutes) =>
    expect(serviceMinutes(text, 60)).toBe(minutes));
});

describe("booking in the chat", () => {
  it("books in one yes when the customer names the service, day and time", async () => {
    const maria = customer();
    expect(await maria.say("Can I get a haircut tomorrow at 3pm?")).toBe("Thu, Dec 31 at 3:00 PM is free. Reply YES to book it, or tell me another time.");
    expect(maria.booked).toEqual([]);
    expect(await maria.say("yes")).toBe("Booked: Haircut, Thu, Dec 31 at 3:00 PM, for Maria Lopez. To move or cancel it, reply CHANGE.");
    expect(maria.booked[0]).toMatchObject({ service: "Haircut", minutes: 30, name: "Maria Lopez" });
    expect(maria.booked[0].at.toISOString()).toBe("2026-12-31T20:00:00.000Z");
    expect(maria.state).toBeNull();
  });

  it("walks a customer from service to number", async () => {
    const maria = customer();
    expect(await maria.say("I want to book an appointment")).toContain("1. Haircut\n2. Color");
    expect(await maria.say("2")).toMatch(/Next free times:\n1\. Wed, Dec 30/);
    expect(await maria.say("3")).toContain("Booked: Color, Thu, Dec 31");
    expect(maria.booked[0].minutes).toBe(120);
  });

  it("keeps the day given before the service was known", async () => {
    const maria = customer();
    await maria.say("Can I book for tomorrow at 11am?");
    expect(await maria.say("haircut")).toContain("Thu, Dec 31 at 11:00 AM is free");
  });

  it("never offers a taken time and suggests the nearest free ones", async () => {
    const start = Date.parse("2026-12-31T20:00:00Z");
    const maria = customer({ busy: [{ start, end: start + 3_600_000 }] });
    const reply = await maria.say("haircut tomorrow at 3pm, can I book it?");
    expect(reply).toContain("Thu, Dec 31 at 3:00 PM is not free.");
    expect(reply).toContain("2:30 PM");
    expect(reply).not.toContain("1. Thu, Dec 31 at 3:00 PM");
  });

  it("offers again when somebody else was faster", async () => {
    const maria = customer({ full: 1 });
    await maria.say("Can I get a haircut tomorrow at 3pm?");
    expect(await maria.say("yes")).toContain("somebody just took that time");
    expect(await maria.say("1")).toContain("Booked:");
    expect(maria.booked).toHaveLength(1);
  });

  it("asks for the name and the detail of that industry, and only then books", async () => {
    const caller = customer({ name: "+13055550100", industry: "home_services", services: [{ name: "Water heater" }] });
    expect(await caller.say("My water heater is leaking, can someone come tomorrow at 9am?")).toBe("Thu, Dec 31 at 9:00 AM is free. What name should it be under?");
    expect(await caller.say("My name is Joe Smith.")).toContain("service address");
    expect(await caller.say("12 Oak St, water on the floor")).toContain("Booked: Water heater, Thu, Dec 31 at 9:00 AM, for Joe Smith");
    expect(caller.booked[0].detail).toContain("12 Oak St");
  });

  it("says clearly that a request waits for the owner", async () => {
    const maria = customer({ pending: true });
    await maria.say("Can I get a haircut tomorrow at 3pm?");
    expect(await maria.say("ok")).toContain("not confirmed yet");
  });

  it("answers in Spanish", async () => {
    const maria = customer();
    expect(await maria.say("Quiero reservar un corte, tienen turno mañana a las 3 de la tarde?")).toContain("¿Qué le gustaría reservar?");
    expect(await maria.say("1")).toContain("a las 3:00 PM está libre");
    expect(await maria.say("sí")).toContain("Reservado: Haircut");
  });

  it("lets questions through to the normal answer and keeps the place", async () => {
    const maria = customer();
    await maria.say("I want to book a haircut");
    expect(await maria.say("Do you take credit cards?")).toBeNull();
    expect(await maria.say("1")).toContain("Booked:");
  });

  it("stops asking after two answers it does not understand", async () => {
    const maria = customer();
    await maria.say("I want to book a haircut");
    expect(await maria.say("blue elephants")).toContain("Which day and time");
    expect(await maria.say("purple elephants")).toBeNull();
  });

  it("drops it when the customer changes their mind", async () => {
    const maria = customer();
    await maria.say("I want to book a haircut");
    expect(await maria.say("never mind")).toContain("nothing was booked");
    expect(maria.state).toBeNull();
  });

  it("refuses days it cannot book", async () => {
    const maria = customer();
    expect(await maria.say("Can I get a haircut on June 5?")).toContain("60 days ahead");
    expect(await maria.say("Saturday")).toContain("Nothing free on Sat, Jan 2.");
  });

  const visit = { id: "b1", title: "Haircut", service: "Haircut", at: new Date("2026-12-31T20:00:00Z"), minutes: 30 };
  it("moves a booking, even to a time that touches the old one", async () => {
    const maria = customer({ upcoming: [visit], busy: [{ start: +visit.at, end: +visit.at + 1_800_000 }] });
    expect(await maria.say("CHANGE")).toContain("1. Move it");
    expect(await maria.say("1")).toContain("Next free times");
    expect(await maria.say("tomorrow at 3:15 pm")).toContain("3:15 PM is free");
    expect(await maria.say("yes")).toContain("Booked: Haircut, Thu, Dec 31 at 3:15 PM");
    expect(maria.booked[0].replace).toBe("b1");
  });

  it("cancels only after a yes", async () => {
    const maria = customer({ upcoming: [visit] });
    expect(await maria.say("please cancel my appointment")).toContain("Cancel Haircut, Thu, Dec 31 at 3:00 PM?");
    expect(maria.canceled).toEqual([]);
    expect(await maria.say("yes")).toBe("Your booking is canceled.");
    expect(maria.canceled).toEqual(["b1"]);
  });

  it("does not pretend when there is nothing to cancel", async () => {
    expect(await customer().say("cancel my appointment")).toContain("can't find an open booking");
  });

  it("puts danger before booking", async () => {
    const caller = customer({ industry: "home_services" });
    expect(await caller.say("I smell gas, can someone come today?")).toContain("call 911");
    expect(caller.state).toBeNull();
    expect(await customer({ industry: "home_services" }).say("My gas water heater is leaking, can someone come tomorrow?")).not.toContain("911");
    expect(await customer({ industry: "clinic" }).say("I have chest pain, can I get an appointment")).toContain("911");
  });

  it("never keeps what a patient wrote", async () => {
    const patient = customer({ industry: "clinic", services: [{ name: "Check-up" }] });
    await patient.say("I have a strange rash, can I get an appointment tomorrow at 3pm?");
    await patient.say("new");
    expect(patient.booked[0].detail).toBe("new");
  });
});

describe("service words by type of business", () => {
  const services = [{ name: "Haircut", duration: "30 min" }, { name: "Skin fade" }, { name: "Haircut and beard" }, { name: "Beard trim" }, { name: "Kids haircut" }, { name: "Color", duration: "2 hours" }];

  it.each([
    ["Quiero un corte mañana a las 3", "Haircut"], ["Necesito corte y barba mañana a las 3 de la tarde", "Haircut and beard"], ["¿Puedo cortarme el pelo mañana a las 3?", "Haircut"],
    ["book a cut tomorrow at 3pm", "Haircut"], ["I want a cut and color tomorrow at 3pm", "Color"], ["Book fade tomorrow 3pm", "Skin fade"],
  ])("%s books %s", async (text, service) => {
    const guest = customer({ industry: "salon", services });
    await guest.say(text);
    await guest.say("yes");
    expect(guest.booked[0]?.service).toBe(service);
  });

  it("answers in Spanish and leaves prices to the normal answer", async () => {
    const guest = customer({ industry: "salon", services, name: "" });
    expect(await guest.say("¿Cuánto cuesta un corte?")).toBeNull();
    expect(await guest.say("Quiero un corte mañana a las 3")).toMatch(/libre|disponible/i);
    expect(await guest.say("Carlos")).toMatch(/reserv/i);
  });

  it("uses only the words of that type of business", async () => {
    expect(await customer({ industry: "general", services }).say("Necesito un corte mañana a las 3")).toBeNull();
    const driver = customer({ industry: "auto_repair", services: [{ name: "Oil change" }, { name: "Brakes" }] });
    await driver.say("Necesito cambio de aceite mañana a las 3");
    expect(driver.state?.service).toBe("Oil change");
  });
});

describe("deposits", () => {
  const depositLink = "https://buy.stripe.com/aEU5kD0abc123";
  const visit = { id: "b1", title: "Haircut, Maria", service: "Haircut", at: new Date("2026-12-31T19:00:00Z"), minutes: 30 };
  const book = async (chat: ReturnType<typeof customer>, ask = "I want to book a haircut tomorrow at 3pm", yes = "yes") => {
    await chat.say(ask);
    return chat.say(yes);
  };
  const move = async (chat: ReturnType<typeof customer>) => {
    await chat.say("I need to move my appointment");
    await chat.say("tomorrow at 4pm");
    return chat.say("yes");
  };

  it("sends the link once the booking is confirmed", async () => {
    expect(await book(customer({ depositLink }))).toMatch(/^Booked: [\s\S]*\nPlease pay the deposit here: https:\/\/buy\.stripe\.com\/aEU5kD0abc123$/);
    expect(await book(customer({ depositLink }), "Quiero reservar un haircut mañana a las 3 pm", "sí")).toContain(`pague el depósito aquí: ${depositLink}`);
  });

  it("asks for no money without a link, or before the owner says yes", async () => {
    expect(await book(customer())).not.toMatch(/deposit/i);
    const waiting = await book(customer({ depositLink, pending: true }));
    expect(waiting).toContain("not confirmed yet");
    expect(waiting).not.toContain("stripe");
  });

  it("does not ask again when a confirmed booking is moved", async () => {
    const moved = await move(customer({ depositLink, upcoming: [{ ...visit, confirmed: true }] }));
    expect(moved).toMatch(/^Booked/);
    expect(moved).not.toContain("stripe");
    expect(await move(customer({ depositLink, upcoming: [visit] }))).toContain(depositLink);
  });

  it("accepts only a live Stripe payment link", () => {
    expect(stripeLink(` ${depositLink}/?locale=es `)).toBe(depositLink);
    for (const bad of ["http://buy.stripe.com/aEU5kD0abc123", "https://buy.stripe.com.evil.test/aEU5kD0abc", "https://buy.stripe.com@evil.test/aEU5kD0abc", "https://buy.stripe.com/test_aEU5kD0abc", "https://dashboard.stripe.com/x", "javascript:alert(1)", "", null, {}]) expect(stripeLink(bad)).toBe("");
    expect(bookingSettings({ depositLink: "https://evil.test" }).depositLink).toBe("");
  });
});
