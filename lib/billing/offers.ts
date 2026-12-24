import { createAdminSupabaseClient } from "@/lib/auth";
import { FOUNDING_SEATS, OFFERS, type Offer } from "./offer-prices";

export * from "./offer-prices";

/** How long an unpaid checkout holds a founding seat. Stripe closes the page at the same moment. */
export const SEAT_HOLD_MINUTES = 60;

/**
 * Founding price while seats are left, counted from paid and still-open checkouts of other workspaces.
 * Uses an admin client: a business can only see its own checkouts.
 * Two checkouts started in the same second could share the last seat; that costs one extra founding client.
 */
export async function getOfferForWorkspace(
  workspaceId: string,
  admin = createAdminSupabaseClient(),
): Promise<{ offer: Offer; seatsLeft: number }> {
  const { data, error } = await admin
    .from("payment_checkouts")
    .select("workspace_id, status, created_at")
    .eq("metadata->>offer", "founding")
    .in("status", ["paid", "pending"]);
  if (error) throw new Error("Could not check founding seats.");

  const heldSince = Date.now() - SEAT_HOLD_MINUTES * 60_000;
  const taken = new Set(
    (data ?? [])
      .filter((row) => row.status === "paid" || new Date(row.created_at).getTime() > heldSince)
      .map((row) => row.workspace_id),
  );
  const alreadyFounding = (data ?? []).some((row) => row.status === "paid" && row.workspace_id === workspaceId);
  taken.delete(workspaceId);

  const seatsLeft = Math.max(0, FOUNDING_SEATS - taken.size);
  return { offer: seatsLeft > 0 || alreadyFounding ? OFFERS.founding : OFFERS.standard, seatsLeft };
}

async function stripe(secretKey: string, path: string, body?: URLSearchParams, idempotencyKey?: string) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: body?.toString(),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Stripe price setup failed: ${data?.error?.message || response.statusText}`);
  return data;
}

/** Finds the approved Stripe price by its name, or creates it once. Refuses a price with another amount. */
async function ensurePrice(secretKey: string, key: string, dollars: number, name: string, monthly: boolean): Promise<string> {
  const found = await stripe(secretKey, `prices?active=true&limit=1&lookup_keys[]=${key}`);
  let price = found?.data?.[0];
  if (!price) {
    const params = new URLSearchParams({
      currency: "usd",
      unit_amount: String(dollars * 100),
      lookup_key: key,
      "product_data[name]": name,
    });
    if (monthly) params.set("recurring[interval]", "month");
    price = await stripe(secretKey, "prices", params, `j10-create-${key}`);
  }
  const interval = price?.recurring?.interval ?? null;
  if (price?.unit_amount !== dollars * 100 || price?.currency !== "usd" || interval !== (monthly ? "month" : null)) {
    throw new Error(`Stripe price ${key} does not match the approved amount.`);
  }
  return price.id;
}

export async function ensureOfferPrices(secretKey: string, offer: Offer) {
  const monthlyPriceId = await ensurePrice(secretKey, offer.monthlyKey, offer.monthly, "J10 Front Desk", true);
  const setupPriceId = await ensurePrice(secretKey, offer.setupKey, offer.setup, "J10 Front Desk: done-for-you setup", false);
  return { monthlyPriceId, setupPriceId };
}

const lookupKeys = new Map<string, string | null>();

/** Stripe events often carry only the price id. This gets the approved name behind it. */
export async function fetchPriceLookupKey(priceId: string): Promise<string | null> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey?.startsWith("sk_") || !/^price_[A-Za-z0-9]+$/.test(priceId)) return null;
  const cached = lookupKeys.get(priceId);
  if (cached !== undefined) return cached;
  const price = await stripe(secretKey, `prices/${priceId}`);
  const key = price?.lookup_key ?? null;
  lookupKeys.set(priceId, key);
  return key;
}
