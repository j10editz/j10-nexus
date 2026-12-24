import { describe, expect, it } from "vitest";
import { languageOf, matchService, readChoice, readDay, readTimes, readWindow, saysNo, saysYes, wantsBooking, wantsChange } from "@/lib/booking/understand";

// Wednesday
const today = "2026-12-30";

describe("the day a customer means", () => {
  it.each([
    ["today", "2026-12-30"],
    ["tomorrow at 3", "2026-12-31"],
    ["mañana", "2026-12-31"],
    ["mañana por la mañana", "2026-12-31"],
    ["pasado mañana", "2027-01-01"],
    ["the day after tomorrow", "2027-01-01"],
    ["Friday", "2027-01-01"],
    ["wednesday", "2026-12-30"],
    ["next Friday", "2027-01-08"],
    ["next monday", "2027-01-04"],
    ["el próximo lunes", "2027-01-04"],
    ["next week", "2027-01-04"],
    ["Jan 5", "2027-01-05"],
    ["5 de enero", "2027-01-05"],
    ["December 31st please", "2026-12-31"],
    ["1/15", "2027-01-15"],
    ["15/1", "2027-01-15"],
    ["2027-02-03", "2027-02-03"],
    ["the 4th", "2027-01-04"],
    ["sábado", "2027-01-02"],
  ])("%s", (text, day) => expect(readDay(text, today)).toBe(day));

  it.each(["por la mañana", "3pm", "hello", "123 Main Street", "February 30", "I may need help"])("%s has no day", (text) =>
    expect(readDay(text, today)).toBeNull());
});

describe("the time a customer means", () => {
  it.each([
    ["3pm", [900]],
    ["3:30 p.m.", [930]],
    ["at 3", [180, 900]],
    ["a las 3 de la tarde", [900]],
    ["15:00", [900]],
    ["10:15", [615, 1335]],
    ["noon", [720]],
    ["12 pm", [720]],
    ["12 am", [0]],
    ["9 o'clock", [540, 1260]],
    ["tomorrow", []],
    ["1/15", []],
    ["party of 6", []],
    ["305-555-0100", []],
  ])("%s", (text, times) => expect(readTimes(text)).toEqual(times));

  it("reads parts of the day", () => {
    expect(readWindow("in the morning")!(600)).toBe(true);
    expect(readWindow("por la tarde")!(600)).toBe(false);
    expect(readWindow("after 3")!(870)).toBe(false);
    expect(readWindow("after 3")!(900)).toBe(true);
    expect(readWindow("before 11am")!(660)).toBe(false);
    expect(readWindow("Friday")).toBeNull();
  });
});

describe("what a customer wants", () => {
  const services = ["Haircut", "Beard trim", "Water heater", "Drain cleaning"];
  it.each([
    "I'd like to book an appointment", "Can someone come tomorrow?", "Can I get a haircut on Saturday?", "do you have any openings this week",
    "Table for six tomorrow night?", "Quiero una cita", "¿Tienen disponibilidad mañana?", "book", "book water heater 1/5 at 9am", "Can I book for tomorrow?", "I need drain cleaning today",
  ])("%s starts a booking", (text) => expect(wantsBooking(text, services, today)).toBe(true));
  it.each([
    "How much is a haircut?", "Are you open on Saturday?", "What do you offer?", "Thanks!", "cancel my appointment", "¿Cuánto cuesta una cita?", "I read a book", "My order is late",
  ])("%s does not", (text) => expect(wantsBooking(text, services, today)).toBe(false));

  it.each([
    ["cancel", "cancel"], ["Please cancel my appointment", "cancel"], ["I need to reschedule", "move"], ["can we change the time", "move"],
    ["quiero cancelar mi cita", "cancel"], ["CHANGE", "change"], ["cancel my order", null], ["cancel my subscription", null], ["hello", null],
  ])("%s", (text, wanted) => expect(wantsChange(text)).toBe(wanted));

  it("matches the service, a choice, yes and no", () => {
    expect(matchService("my water heater is leaking", services)).toBe("Water heater");
    expect(matchService("two haircuts", services)).toBe("Haircut");
    expect(matchService("something else", services)).toBeNull();
    expect(readChoice("2")).toBe(2);
    expect(readChoice("the second one")).toBe(2);
    expect(readChoice("option 3.")).toBe(3);
    expect(readChoice("2 people")).toBeNull();
    expect(saysYes("Sí")).toBe(true);
    expect(saysYes("yesterday")).toBe(false);
    expect(saysNo("No, later")).toBe(true);
    expect(saysNo("November")).toBe(false);
    expect(languageOf("quiero una cita")).toBe("es");
    expect(languageOf("Can I book?")).toBe("en");
  });
});
