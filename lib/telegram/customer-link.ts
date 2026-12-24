const OFFICIAL_BOT = "j10_nexus_leads_bot";

/** Permanent link a business gives its customers. It names one connection; it grants no access. */
export function getTelegramCustomerLink(integrationId: string): string {
  return `https://t.me/${OFFICIAL_BOT}?start=w_${integrationId.replace(/-/g, "")}`;
}

export function parseTelegramCustomerLink(param: string): string | null {
  const parts = param.match(/^w_([0-9a-f]{8})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{4})([0-9a-f]{12})$/);
  return parts ? parts.slice(1).join("-") : null;
}
