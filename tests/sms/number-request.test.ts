import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: null as string | null, current: null as { status: string } | null, writes: [] as unknown[], alert: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({ id: "u" }),
  createAdminSupabaseClient: () => ({
    from: (table: string) => {
      const answer = { data: table === "workspaces" ? { id: "hq" } : state.current, error: null };
      const query: Record<string, unknown> = new Proxy({}, {
        get: (_, name: string) => name === "then"
          ? (done: (value: unknown) => void) => done(answer)
          : (...args: unknown[]) => { if (name === "upsert") state.writes.push(args[0]); return query; },
      });
      return query;
    },
  }),
}));
vi.mock("@/lib/workspaces/server", () => ({
  requireApiWorkspaceContext: async () => ({ context: { workspace: { id: "w", name: "Glow" }, user: { id: "u" } }, error: null }),
  getUserPlatformRole: async () => state.role,
}));
vi.mock("@/lib/notifications/owner-alerts", () => ({ alertWorkspaceOwners: state.alert }));

import { GET, POST } from "@/app/api/text-number/route";
import { GET as LIST, PATCH } from "@/app/api/text-number/requests/route";
import { readNumberDetails } from "@/lib/sms/number-request";

const owner = {
  hasEin: false, agreed: true, legalName: "Glow Studio", website: "", street: "1 Main St", city: "Miami", state: "fl", zip: "33101",
  firstName: "Ana", lastName: "Diaz", email: "ana@glow.example", cell: "(305) 555-0123",
};
const post = (body: unknown) => POST(new Request("https://j10.example", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => { state.role = null; state.current = null; state.writes = []; state.alert.mockReset(); });

describe("details for a text number", () => {
  it("accepts an owner without an EIN and cleans what they typed", () => {
    expect(readNumberDetails(owner)).toMatchObject({ details: { cell: "+13055550123", state: "FL", jobTitle: "Owner", businessType: "" } });
  });

  it("asks a company for its type and job title", () => {
    const company = { ...owner, hasEin: true, jobTitle: "CEO" };
    expect(readNumberDetails(company)).toEqual({ error: "Choose the type of company." });
    expect(readNumberDetails({ ...company, businessType: "LLC", website: "glow.example" })).toMatchObject({ details: { website: "https://glow.example" } });
    expect(readNumberDetails({ ...company, businessType: "LLC", jobTitle: "" })).toHaveProperty("error");
  });

  it.each([
    [{ agreed: false }], [{ hasEin: undefined }], [{ cell: "555-0123" }], [{ zip: "ABC" }], [{ state: "Florida" }], [{ email: "ana" }], [{ legalName: " " }], [{ street: "123-45-6789" }],
  ])("refuses %j", (change) => expect(readNumberDetails({ ...owner, ...change })).toHaveProperty("error"));

  it("saves the request and alerts J10 without personal details", async () => {
    expect((await post(owner)).status).toBe(200);
    expect(state.writes).toEqual([expect.objectContaining({ workspace_id: "w" })]);
    const alert = JSON.stringify(state.alert.mock.calls[0][1]);
    expect(state.alert.mock.calls[0][1].workspaceId).toBe("hq");
    expect(alert).not.toMatch(/Ana|Diaz|Main|3055550123|ana@/);
  });

  it("locks the details once the carriers have them, and never sends them back to the page", async () => {
    state.current = { status: "waiting" };
    expect((await post(owner)).status).toBe(409);
    expect(state.writes).toEqual([]);
    expect(await (await GET()).json()).toEqual({ success: true, status: "waiting" });
  });

  it("shows the list only to the founder of J10", async () => {
    const change = () => PATCH(new Request("https://j10.example", { method: "PATCH", body: "{}" }));
    for (const role of [null, "platform_admin"]) {
      state.role = role;
      expect((await LIST()).status).toBe(404);
      expect((await change()).status).toBe(404);
    }
    state.role = "platform_founder";
    expect((await change()).status).toBe(400);
  });

  it("keeps the table closed to browsers", () => {
    const sql = readFileSync("supabase/migrations/20270104_text_number_requests.sql", "utf8");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on public.text_number_requests from public, anon, authenticated");
  });

  it("does not offer the unofficial WhatsApp link", () => {
    expect(readFileSync("components/whatsapp/WhatsAppConnectionChoice.tsx", "utf8")).not.toMatch(/WhatsAppQrConnection|"qr"/);
  });
});
