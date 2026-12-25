import { describe, expect, it } from "vitest";
import { readyAnswer } from "@/lib/ai/ready-answers";

const facts = {
  business_hours: "Mon-Fri 9-6, Sat 10-2",
  services: [{ name: "Haircut", price: "$45", duration: "45 min" }, { name: "Kids haircut", price: "$30" }, { name: "Hair color", price: "$120" }, { name: "Beard trim", price: "" }],
  faqs: [{ question: "Do you accept walk-ins?", answer: "Yes, before noon." }, { question: "Is there parking?", answer: "Free parking behind the shop." }],
};
const ask = (text: string, booking = false) => readyAnswer(text, facts, booking);

describe("answers that need no AI", () => {
  it.each(["What are your hours?", "hours", "Hi, what time do you open?", "When do you close?", "¿Cuál es su horario?", "Hola, a qué hora abren?"])("hours: %s", (text) =>
    expect(ask(text)).toContain("Mon-Fri 9-6, Sat 10-2"));

  it("prices, in the customer's language", () => {
    expect(ask("How much is a haircut?")).toBe("Haircut: $45 (45 min).");
    expect(ask("hi how much for kids haircuts please")).toBe("Kids haircut: $30.");
    expect(ask("How much is a haircut?", true)).toBe("Haircut: $45 (45 min). To pick a time, reply BOOK.");
    expect(ask("¿Cuánto cuesta haircut?", true)).toContain("responda RESERVAR");
    expect(ask("how much is hair")).toBe("Hair color: $120.");
  });

  it("the list of services and saved questions", () => {
    expect(ask("What services do you offer?")).toBe("We offer:\n• Haircut: $45 (45 min)\n• Kids haircut: $30\n• Hair color: $120\n• Beard trim");
    expect(ask("do you accept walk-ins")).toBe("Yes, before noon.");
    expect(ask("Is there parking?")).toBe("Free parking behind the shop.");
  });

  it.each([
    "Are you open on Christmas?", "Are you open now?", "How much is a haircut on Sunday?", "How much is a haircut for my dog?", "How much is a perm?",
    "How much is a beard trim?", "how much?", "Is there parking for a truck?", "Do you accept cards?", "What are your prices?", "my hair is falling out after the color, what do I do",
    "What are your hours and do you do weddings?", "Quels sont vos horaires ?", "ok", "",
  ])("leaves this to the AI or a person: %s", (text) => expect(ask(text)).toBeNull());

  it("says nothing the owner did not write", () => {
    expect(readyAnswer("hours", {})).toBeNull();
    expect(readyAnswer("what services do you offer", { services: [] })).toBeNull();
    expect(readyAnswer("prices", { services: [{ name: "Haircut", price: "$45" }] })).toBe("Our prices:\n• Haircut: $45");
  });
});
