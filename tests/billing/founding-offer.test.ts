import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureOfferPrices, getOfferForWorkspace, OFFERS } from "@/lib/billing/offers";
import { processStripeWebhookEvent } from "@/lib/billing/stripe-webhook";

type Checkout = { workspace_id: string; status: string; created_at: string };
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const paid = (id: string): Checkout => ({ workspace_id: id, status: "paid", created_at: minutesAgo(9999) });

function admin(rows: Checkout[]) {
  const query = { select: () => query, eq: () => query, in: async () => ({ data: rows, error: null }) };
  return { from: () => query } as never;
}
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe("founding offer", () => {
  it("gives the first five clients $199 + $99, then $299 + $149", async () => {
    const four = ["a", "b", "c", "d"].map(paid);
    expect(await getOfferForWorkspace("new", admin(four))).toEqual({ offer: OFFERS.founding, seatsLeft: 1 });
    expect(await getOfferForWorkspace("new", admin([...four, paid("e")]))).toEqual({ offer: OFFERS.standard, seatsLeft: 0 });
    expect(OFFERS.founding).toMatchObject({ setup: 199, monthly: 99 });
    expect(OFFERS.standard).toMatchObject({ setup: 299, monthly: 149 });
  });

  it("counts a business once, holds a seat for an open checkout and frees it after an hour", async () => {
    const four = ["a", "b", "c", "d"].map(paid);
    const open = (age: number) => ({ workspace_id: "e", status: "pending", created_at: minutesAgo(age) });
    expect((await getOfferForWorkspace("new", admin([...four, paid("a")]))).seatsLeft).toBe(1);
    expect((await getOfferForWorkspace("new", admin([...four, open(5)]))).seatsLeft).toBe(0);
    expect((await getOfferForWorkspace("new", admin([...four, open(61)]))).seatsLeft).toBe(1);
    expect((await getOfferForWorkspace("e", admin([...four, open(5)]))).offer).toBe(OFFERS.founding);
  });
});

describe("Stripe prices for the offer", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("creates both prices once when they are missing", async () => {
    const created: URLSearchParams[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method === "GET") return json({ data: [] });
      const body = new URLSearchParams(String(init.body));
      created.push(body);
      return json({
        id: `price_${created.length}`,
        currency: "usd",
        unit_amount: Number(body.get("unit_amount")),
        recurring: body.get("recurring[interval]") ? { interval: "month" } : null,
      });
    });
    expect(await ensureOfferPrices("sk_test_x", OFFERS.founding)).toEqual({ monthlyPriceId: "price_1", setupPriceId: "price_2" });
    expect(created.map((body) => [body.get("unit_amount"), body.get("recurring[interval]")])).toEqual([["9900", "month"], ["19900", null]]);
  });

  it("refuses an existing price with the wrong amount", async () => {
    vi.stubGlobal("fetch", async () => json({ data: [{ id: "price_1", currency: "usd", unit_amount: 4900, recurring: { interval: "month" } }] }));
    await expect(ensureOfferPrices("sk_test_x", OFFERS.standard)).rejects.toThrow("does not match");
  });
});

describe("first invoice with a setup fee", () => {
  beforeEach(() => vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x"));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("activates the plan from its own line, even when the setup fee comes first and only ids are sent", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      json({ lookup_key: url.endsWith("price_planA") ? OFFERS.founding.monthlyKey : OFFERS.founding.setupKey }),
    );
    let saved: Record<string, unknown> = {};
    const query: Record<string, unknown> = {
      select: () => query, eq: () => query, or: () => query, limit: () => query, insert: () => query,
      update: () => query,
      upsert: (row: Record<string, unknown>) => ((saved = row), query),
      single: async () => ({ data: { id: "sub_row" }, error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
    };
    const supabase = {
      from: (table: string) => (table === "workspaces" ? { ...query, select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "ws_1" } }) }) }) } : query),
    } as never;

    const result = await processStripeWebhookEvent(supabase, {
      id: "evt_1",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_1", customer: "cus_1", subscription: "sub_1", status: "paid", amount_paid: 29800,
          metadata: { workspace_id: "ws_1" },
          lines: {
            data: [
              { pricing: { price_details: { price: "price_setupA" } }, period: { start: 1_800_000_000, end: 1_800_000_000 } },
              { pricing: { price_details: { price: "price_planA" } }, period: { start: 1_800_000_000, end: 1_802_592_000 } },
            ],
          },
        },
      },
    });

    expect(result.action).toBe("invoice_paid_provisioned");
    expect(saved).toMatchObject({ plan_id: "growth", monthly_message_limit: 1000, status: "active" });
    expect(saved.current_period_end).toBe(new Date(1_802_592_000_000).toISOString());
  });
});
