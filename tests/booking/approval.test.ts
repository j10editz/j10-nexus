import { beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ booking: {} as Record<string, unknown>, config: {} as Record<string, unknown>, told: [] as string[], until: "" }));

vi.mock("@/lib/workspaces/server", () => ({ requireApiWorkspaceContext: async () => ({ context: { workspace: { id: "w1" }, user: { id: "u1" } } }) }));
vi.mock("@/lib/auth", () => {
  const query: Record<string, unknown> = { maybeSingle: async () => ({ data: world.booking, error: null }) };
  for (const step of ["update", "eq", "in", "select"]) query[step] = () => query;
  query.lte = (_column: string, value: string) => { world.until = value; return query; };
  return { createServerSupabaseClient: () => ({ from: () => query }), createAdminSupabaseClient: () => ({}) };
});
vi.mock("@/lib/ai/telegram-assistant", () => ({ getWorkspaceBotConfig: async () => ({ config: world.config, brandName: "Glow Studio" }) }));
vi.mock("@/lib/booking/desk", () => ({ reserveBooking: vi.fn() }));
vi.mock("@/lib/booking/worker", () => ({ tellCustomer: async (_db: unknown, _booking: unknown, body: string) => { world.told.push(body); return "sent"; } }));
vi.mock("@/lib/revenue/bookings", () => ({ getWorkspaceBookings: vi.fn() }));

import { PATCH } from "@/app/api/crm/bookings/route";

const depositLink = "https://buy.stripe.com/aEU5kD0abc123";
const answer = async (status: string) => {
  const response = await PATCH(new Request("http://localhost/api/crm/bookings", { method: "PATCH", body: JSON.stringify({ id: "b1", status }) }));
  expect(response.status).toBe(200);
  return world.told[0];
};

describe("the owner answers a booking that waits", () => {
  beforeEach(() => {
    world.told = [];
    world.config = { timezone: "America/New_York", booking: { enabled: true, depositLink } };
    world.booking = { id: "b1", workspace_id: "w1", scheduled_at: new Date(Date.now() + 864e5).toISOString(), metadata: { service: "Color", lang: "en" } };
  });

  it("sends the deposit link with the yes", async () => {
    expect(await answer("scheduled")).toMatch(/confirmed[\s\S]*\nPlease pay the deposit here: https:\/\/buy\.stripe\.com\/aEU5kD0abc123$/);
  });

  it("never asks for money with a no, for a moved booking, or without a link", async () => {
    expect(await answer("canceled")).not.toContain("stripe");
    world.told = [];
    world.booking.metadata = { service: "Color", lang: "en", confirmed: true };
    expect(await answer("scheduled")).not.toContain("stripe");
    world.told = [];
    world.booking.metadata = { service: "Color", lang: "en" };
    world.config.booking = { enabled: true };
    expect(await answer("scheduled")).not.toMatch(/deposit/i);
  });

  it("ends only a visit that has started, and cancels any", async () => {
    for (const status of ["completed", "no_show"]) {
      await answer(status);
      expect(Math.abs(Date.parse(world.until) - Date.now())).toBeLessThan(5000);
    }
    await answer("canceled");
    expect(world.until).toBe("infinity");
  });
});
