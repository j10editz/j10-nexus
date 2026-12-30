export type NumberStatus = "requested" | "waiting" | "approved";

export interface NumberDetails {
  hasEin: boolean;
  legalName: string;
  /** Only for a business with an EIN. */
  businessType: string;
  website: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  firstName: string;
  lastName: string;
  jobTitle: string;
  email: string;
  cell: string;
}

export const BUSINESS_TYPES = ["LLC", "Corporation", "Partnership", "Non-profit", "Co-operative"];

/** Checks the form. Returns the first problem in words the owner understands. */
export function readNumberDetails(input: unknown): { details: NumberDetails } | { error: string } {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const text = (key: string, max = 120) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "");
  if (typeof body.hasEin !== "boolean") return { error: "Tell us if the business has an EIN." };
  if (body.agreed !== true) return { error: "Tick the box to let us register your number." };

  const digits = text("cell").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const site = text("website", 200);
  const details: NumberDetails = {
    hasEin: body.hasEin,
    legalName: text("legalName"),
    businessType: body.hasEin ? text("businessType") : "",
    website: site && !/^https?:\/\//i.test(site) ? `https://${site}` : site,
    street: text("street"),
    city: text("city"),
    state: text("state").toUpperCase(),
    zip: text("zip"),
    firstName: text("firstName"),
    lastName: text("lastName"),
    jobTitle: body.hasEin ? text("jobTitle") : "Owner",
    email: text("email", 200),
    cell: `+1${digits}`,
  };
  const { hasEin, legalName, street, city, firstName, lastName, jobTitle } = details;
  if (![legalName, street, city, firstName, lastName, jobTitle].every(Boolean)) return { error: "Fill in every box." };
  if (Object.values(details).some((value) => /\b\d{3}-\d{2}-\d{4}\b/.test(String(value)))) return { error: "Never write a Social Security number here." };
  if (hasEin && !BUSINESS_TYPES.includes(details.businessType)) return { error: "Choose the type of company." };
  if (!/^[A-Z]{2}$/.test(details.state)) return { error: "Write the state as two letters, like FL." };
  if (!/^\d{5}(-\d{4})?$/.test(details.zip)) return { error: "Check the ZIP code." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) return { error: "Check the email." };
  if (!/^[2-9]\d{9}$/.test(digits)) return { error: "Write a US cell number with the area code." };
  if (details.website && !URL.canParse(details.website)) return { error: "Check the website address." };
  return { details };
}
