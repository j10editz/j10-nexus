import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  context: null as unknown,
  subscription: null as Record<string, unknown> | null,
  adminUpdates: [] as Array<Record<string, unknown>>,
  webhookDb: null as unknown,
}));

vi.mock("@/lib/telegram/bot-token", () => ({ resolveTelegramBotToken: vi.fn(async () => "token") }));
vi.mock("@/lib/integrations/webhooks/service-client", () => ({ createWebhookServiceClient: () => mocks.webhookDb }));
vi.mock("@/lib/workspaces/server", () => ({
  requireApiWorkspaceContext: async () =>
    mocks.context
      ? { context: mocks.context, error: null }
      : { context: null, error: Response.json({ error: "Authentication required" }, { status: 401 }) },
}));
vi.mock("@/lib/auth", () => {
  const read = { select: () => read, eq: () => read, maybeSingle: async () => ({ data: mocks.subscription, error: null }) };
  return {
    createServerSupabaseClient: () => ({ from: () => read }),
    createAdminSupabaseClient: () => ({
      from: () => ({
        update: (values: Record<string, unknown>) => {
          mocks.adminUpdates.push(values);
          return { eq: async () => ({ error: null }) };
        },
      }),
    }),
  };
});

import { POST as cancel } from "@/app/api/billing/cancel/route";
import { POST as reactivate } from "@/app/api/billing/reactivate/route";
import { POST as checkout } from "@/app/api/commerce/checkout/route";
import { POST as metaWebhook } from "@/app/api/webhooks/whatsapp/meta/route";
import { generateAndSendTelegramAIResponse } from "@/lib/ai/telegram-assistant";
import { optOutRequest } from "@/lib/messaging/opt-out";
import { alertWorkspaceOwners } from "@/lib/notifications/owner-alerts";
import { dispatchOmnichannelMessage } from "@/lib/omnichannel/dispatch";
import { dispatchTwilioInboundMessage } from "@/lib/omnichannel/dispatcher";
import { processWhatsAppPayload } from "@/lib/whatsapp/webhook-handler";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

/** A small in-memory database: equality filters, inserts, updates and forced insert errors. */
function database(tables: Record<string, Row[]>, failInsert: (table: string, row: Row) => { code: string } | null = () => null) {
  let nextId = 0;
  const rpc: Array<{ name: string; args: Row }> = [];
  const from = (table: string) => {
    const filters: Array<(row: Row) => boolean> = [];
    let change: Row | null = null;
    let inserted: Row[] | null = null;
    let error: { code: string } | null = null;
    const run = () => {
      const rows = inserted ?? (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
      if (change) for (const row of rows) Object.assign(row, change);
      return { data: error ? null : rows, error };
    };
    const one = async () => ({ data: run().data?.[0] ?? null, error });
    const chain: Row = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      gte: () => chain,
      eq: (column: string, value: unknown) => {
        const [root, key] = column.split("->>");
        filters.push((row) => (key ? row[root]?.[key] : row[root]) === value);
        return chain;
      },
      is: (column: string, value: unknown) => (filters.push((row) => (row[column] ?? null) === value), chain),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), chain),
      update: (values: Row) => ((change = values), chain),
      insert: (values: Row | Row[]) => {
        const rows = [values].flat().map((row) => ({ id: `${table}-${++nextId}`, ...row }));
        error = failInsert(table, rows[0]);
        if (!error) (tables[table] ??= []).push(...rows);
        inserted = rows;
        return chain;
      },
      maybeSingle: one,
      single: one,
      then: (resolve: (value: unknown) => void) => resolve(run()),
    };
    return chain;
  };
  return {
    tables,
    rpcCalls: rpc,
    from,
    rpc: async (name: string, args: Row) => {
      rpc.push({ name, args });
      return { data: { success: true, intake_id: "intake-1", contact_id: "contact-1" }, error: null };
    },
  };
}

const paid = {
  id: "sub-1",
  workspace_id: "ws",
  plan_id: "growth",
  status: "active",
  provenance: "stripe",
  monthly_message_limit: 1000,
  messages_used_this_period: 0,
  current_period_end: new Date(Date.now() + 86_400_000).toISOString(),
};
const owner = { workspace_id: "ws", user_id: "owner-1", role: "owner", status: "active" };
const network = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ ok: true, result: { message_id: 9 } }));

beforeEach(() => {
  vi.stubGlobal("fetch", network);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("RESEND_API_KEY", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  network.mockClear();
  mocks.context = null;
  mocks.subscription = null;
  mocks.adminUpdates.length = 0;
});

describe("payment links and plan changes", () => {
  it("creates no payment link for someone who is not signed in", async () => {
    const response = await checkout(new Request("https://x.test", { method: "POST", body: JSON.stringify({ title: "A", price: 5 }) }));
    expect(response.status).toBe(401);
    expect(network).not.toHaveBeenCalled();
  });

  it.each([
    ["cancel", cancel, { cancel_at_period_end: false }],
    ["reactivate", reactivate, { cancel_at_period_end: true }],
  ])("%s never claims success when Stripe refuses", async (_name, route, state) => {
    mocks.context = { workspace: { id: "ws" } };
    mocks.subscription = { ...paid, stripe_subscription_id: "sub_1", ...state };
    network.mockResolvedValueOnce(Response.json({ error: { code: "x" } }, { status: 400 }));
    const response = await route(new Request("https://x.test", { method: "POST" }) as never);
    expect(response.status).toBe(502);
    expect((await response.json()).success).toBe(false);
    expect(mocks.adminUpdates).toEqual([]);
  });

  it("saves the cancellation with server rights once Stripe confirms it", async () => {
    mocks.context = { workspace: { id: "ws" } };
    mocks.subscription = { ...paid, stripe_subscription_id: "sub_1" };
    network.mockResolvedValueOnce(Response.json({ cancel_at_period_end: true }));
    const response = await cancel(new Request("https://x.test", { method: "POST" }) as never);
    expect(response.status).toBe(200);
    expect(mocks.adminUpdates).toEqual([expect.objectContaining({ cancel_at_period_end: true })]);
  });
});

describe("Telegram replies", () => {
  const thread = (metadata: Row = {}) => ({ id: "thread", workspace_id: "ws", metadata });
  const ask = (db: ReturnType<typeof database>, messageText: string) =>
    generateAndSendTelegramAIResponse({
      supabase: db as never,
      workspaceId: "ws",
      threadId: "thread",
      chatId: "42",
      messageText,
      senderName: "Ana",
    });

  it("stops without an active plan and alerts the owner once", async () => {
    const db = database({ inbox_threads: [thread()], workspace_memberships: [owner] });
    expect((await ask(db, "/privacy")).suppressed).toBe("billing_or_quota_exceeded");
    await ask(db, "/privacy");
    expect(network).not.toHaveBeenCalled();
    expect(db.tables.notifications).toHaveLength(1);
    expect(db.tables.notifications[0]).toMatchObject({ user_id: "owner-1", type: "billing" });
  });

  it("counts each delivered reply", async () => {
    const db = database({ inbox_threads: [thread()], workspace_subscriptions: [paid] });
    expect((await ask(db, "/privacy")).deliveryStatus).toBe("sent");
    expect(db.rpcCalls.map((call) => call.name)).toEqual(["record_verified_workspace_usage"]);
  });

  it("says the team was alerted only when it was", async () => {
    const withOwner = database({ inbox_threads: [thread()], workspace_memberships: [owner] });
    expect((await ask(withOwner, "Can I talk to a real person?")).replyText).toContain("has been alerted");
    expect(withOwner.tables.notifications).toHaveLength(1);
    const withoutOwner = database({ inbox_threads: [thread()] });
    expect((await ask(withoutOwner, "Can I talk to a real person?")).replyText).not.toContain("has been alerted");
  });

  it("obeys STOP until START, even without a plan", async () => {
    const db = database({ inbox_threads: [thread()], workspace_subscriptions: [paid] });
    expect((await ask(db, "Stop")).suppressed).toBe("customer_opted_out");
    expect(network).toHaveBeenCalledTimes(1);
    expect(db.tables.inbox_threads[0].metadata.optedOut).toBe(true);

    expect((await ask(db, "/privacy")).suppressed).toBe("customer_opted_out");
    expect(network).toHaveBeenCalledTimes(1);

    await ask(db, "/start");
    expect(db.tables.inbox_threads[0].metadata.optedOut).toBe(false);
    expect(network).toHaveBeenCalledTimes(2);
  });

  it("wakes a paused chat on /start and still confirms /stop there", async () => {
    const paused = { aiBotEnabled: false, humanHandoff: true };
    const db = database({ inbox_threads: [thread(paused)], workspace_subscriptions: [paid] });
    expect((await ask(db, "/privacy")).suppressed).toBe("ai_disabled_or_human_handoff");
    expect(network).not.toHaveBeenCalled();
    expect((await ask(db, "/start")).deliveryStatus).toBe("sent");
    expect((await ask(db, "/privacy")).deliveryStatus).toBe("sent");

    network.mockClear();
    const stopping = database({ inbox_threads: [thread(paused)] });
    await ask(stopping, "/stop");
    expect(network).toHaveBeenCalledTimes(1);
    expect(stopping.tables.inbox_threads[0].metadata.optedOut).toBe(true);
  });
});

describe("STOP words", () => {
  it.each(["STOP", " stop. ", "/stop", "Unsubscribe", "baja", "arrêt"])("treats %j as a stop", (text) => {
    expect(optOutRequest(text)).toBe("stop");
  });
  it("does not stop on ordinary sentences, and treats carrier words as stop only on SMS", () => {
    expect(optOutRequest("Can you stop by tomorrow?")).toBeNull();
    expect(optOutRequest("cancel")).toBeNull();
    expect(optOutRequest("cancel", "sms")).toBe("stop");
  });
  it("records an SMS STOP as withdrawn consent", async () => {
    const db = database({ lead_intakes: [{ workspace_id: "ws", id: "intake-1", thread_id: "thread" }], inbox_threads: [{ id: "thread", workspace_id: "ws", metadata: {} }] });
    await dispatchTwilioInboundMessage(db as never, { workspaceId: "ws", fromPhone: "+15551234567", toPhone: "+15550000000", body: "STOP", messageSid: "SM1" });
    const consents = db.rpcCalls[0].args.p_consents as Row[];
    expect(consents.map((consent) => [consent.purpose, consent.status])).toEqual([["operational", "revoked"], ["marketing", "revoked"]]);
    expect(db.tables.inbox_threads[0].metadata.optedOut).toBe(true);
  });
});

describe("automated texts", () => {
  const text = (db: ReturnType<typeof database>) =>
    dispatchOmnichannelMessage(db as never, {
      workspaceId: "ws", threadId: "thread", channel: "sms", recipient: "+15551112222", body: "Sorry we missed your call", metadata: { idempotencyKey: "call-1" },
    });
  const tables = () => ({ inbox_threads: [{ id: "thread", workspace_id: "ws", metadata: {} as Row }] });
  beforeEach(() => {
    vi.stubEnv("TWILIO_ACCOUNT_SID", "AC1");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "token");
    vi.stubEnv("TWILIO_FROM_PHONE", "+15550000001");
  });

  it("tries again after a failed text, but never sends a delivered one twice", async () => {
    const db = database(tables());
    network.mockResolvedValueOnce(Response.json({ message: "outage" }, { status: 503 }));
    expect((await text(db)).success).toBe(false);
    network.mockResolvedValueOnce(Response.json({ sid: "SM1", status: "queued" }));
    expect((await text(db)).success).toBe(true);
    expect((await text(db)).success).toBe(true);
    expect(network).toHaveBeenCalledTimes(2);
    expect(db.tables.inbox_messages).toHaveLength(1);
    expect(db.tables.inbox_messages[0].external_message_id).toBe("SM1");
  });

  it("does not claim success for a text that was abandoned mid-send", async () => {
    const abandoned = { id: "m", workspace_id: "ws", idempotency_key: "call-1", provider: "pending", delivery_status: "pending" };
    const at = (age: number) => new Date(Date.now() - age).toISOString();
    expect((await text(database({ ...tables(), inbox_messages: [{ ...abandoned, updated_at: at(120_000) }] }))).success).toBe(false);
    expect((await text(database({ ...tables(), inbox_messages: [{ ...abandoned, updated_at: at(1_000) }] }))).success).toBe(true);
    expect(network).not.toHaveBeenCalled();
  });

  it("keeps a STOP that arrives while a text is being sent", async () => {
    const db = database(tables());
    network.mockImplementationOnce(async () => {
      db.tables.inbox_threads[0].metadata = { optedOut: true };
      return Response.json({ sid: "SM1", status: "queued" });
    });
    await text(db);
    expect(db.tables.inbox_threads[0].metadata.optedOut).toBe(true);
  });
});

describe("WhatsApp deliveries", () => {
  const text = (id: string, from = "15551112222") => ({ id, from, type: "text", timestamp: "1726588800", text: { body: `message ${id}` } });
  const receive = (db: ReturnType<typeof database>, entry: Row[]) =>
    processWhatsAppPayload({
      supabase: db as never,
      connection: { workspaceId: "ws" } as never,
      endpoint: { id: "endpoint", integrationId: "integration" },
      payload: { entry },
      requestUrl: "https://x.test/hook",
    });

  it("saves every message and status in one delivery", async () => {
    const db = database({ inbox_messages: [{ id: "old", workspace_id: "ws", external_message_id: "sent-1", delivery_status: "sent" }] });
    const response = await receive(db, [
      { changes: [{ value: { statuses: [{ id: "sent-1", status: "read" }], messages: [text("a"), text("b", "15553334444")] } }] },
      { changes: [{ value: { messages: [text("c")] } }] },
    ]);
    expect(response.status).toBe(200);
    expect(db.tables.inbox_messages.map((row) => row.external_message_id)).toEqual(["sent-1", "a", "b", "c"]);
    expect(db.tables.inbox_messages[0].delivery_status).toBe("read");
    expect(db.tables.whatsapp_ai_jobs).toHaveLength(3);
  });

  it("asks Meta to send again when one message could not be saved, without repeating the others", async () => {
    let broken = true;
    const db = database({}, (table, row) => {
      if (broken && table === "inbox_messages" && row.external_message_id === "a") return { code: "57014" };
      const taken = table === "whatsapp_ai_jobs" && db.tables.whatsapp_ai_jobs?.some((job) => job.idempotency_key === row.idempotency_key);
      return taken ? { code: "23505" } : null;
    });
    const entry = [{ changes: [{ value: { messages: [text("a"), text("b")] } }] }];
    expect((await receive(db, entry)).status).toBe(500);
    broken = false;
    expect((await receive(db, entry)).status).toBe(200);
    expect(db.tables.inbox_messages.map((row) => row.external_message_id).sort()).toEqual(["a", "b"]);
    expect(db.tables.whatsapp_ai_jobs).toHaveLength(2);
  });

  it("queues the reply on a repeat when the first try saved only the message", async () => {
    let broken = true;
    const db = database({}, (table) => (broken && table === "whatsapp_ai_jobs" ? { code: "57014" } : null));
    const entry = [{ changes: [{ value: { messages: [text("a")] } }] }];
    expect((await receive(db, entry)).status).toBe(500);
    broken = false;
    expect(await (await receive(db, entry)).json()).toMatchObject({ duplicate: true });
    expect(db.tables.inbox_messages).toHaveLength(1);
    expect(db.tables.whatsapp_ai_jobs).toHaveLength(1);
  });

  it("keeps each business's messages apart when one delivery carries several numbers", async () => {
    const business = (key: string) => ({
      id: `int-${key}`,
      workspace_id: `ws-${key}`,
      provider: "whatsapp-business",
      status: "connected",
      external_account_id: `phone-${key}`,
      public_configuration: { webhook_subscribed: true },
    });
    const endpoint = (key: string) => ({ id: `end-${key}`, workspace_id: `ws-${key}`, integration_id: `int-${key}`, status: "active" });
    const db = database({
      integrations: [business("a"), business("b")],
      integration_webhook_endpoints: [endpoint("a"), endpoint("b")],
    });
    mocks.webhookDb = db;
    vi.stubEnv("META_WHATSAPP_APP_SECRET", "test-secret");
    const change = (phone: string, id: string) => ({ value: { metadata: { phone_number_id: phone }, messages: [text(id)] } });
    const deliver = (changes: Row[]) => {
      const body = JSON.stringify({ entry: [{ changes }] });
      const signature = createHmac("sha256", "test-secret").update(body).digest("hex");
      return metaWebhook(
        new Request("https://x.test/hook", { method: "POST", body, headers: { "x-hub-signature-256": `sha256=${signature}` } })
      );
    };

    const response = await deliver([change("phone-a", "a1"), change("unknown", "u1"), change("phone-b", "b1")]);
    expect(response.status).toBe(200);
    expect(db.tables.inbox_messages.map((row) => [row.workspace_id, row.external_message_id])).toEqual([
      ["ws-a", "a1"],
      ["ws-b", "b1"],
    ]);
    expect((await deliver([change("unknown", "u2")])).status).toBe(404);
  });
});

describe("owner alerts", () => {
  it("reports failure instead of pretending someone was told", async () => {
    const alert = { workspaceId: "ws", title: "t", message: "m", type: "ai" as const };
    expect(await alertWorkspaceOwners(database({}) as never, alert)).toBe(false);
    const broken = database({ workspace_memberships: [owner] }, () => ({ code: "x" }));
    expect(await alertWorkspaceOwners(broken as never, alert)).toBe(false);
  });
});

describe("legal basics", () => {
  const read = (file: string) => readFileSync(file, "utf8");
  const sources = ["app", "components", "lib"].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(tsx?|css)$/.test(file))
      .map((file) => read(`${dir}/${file}`)),
  );

  it("never loads a font from Google", () => {
    expect(sources.filter((source) => /next\/font\/google|fonts\.(googleapis|gstatic)\.com/.test(source))).toEqual([]);
  });

  it("has no analytics or session recording", () => {
    const tools = /posthog|hotjar|fullstory|logrocket|clarity\.ms|googletagmanager|@vercel\/analytics|mixpanel|rrweb/i;
    expect(tools.test(read("package.json"))).toBe(false);
    expect(sources.filter((source) => /googletagmanager\.com|clarity\.ms|static\.hotjar|rrweb/i.test(source))).toEqual([]);
  });

  it("shows the renewal terms right above the payment button", () => {
    const page = read("app/dashboard/settings/billing/page.tsx");
    expect(page.match(/<RenewalTerms[\s\S]{0,260}?handleCheckout\(/g)).toHaveLength(1);
    expect(page).toContain("charged automatically every month until you cancel");
  });

  it("asks for 18+ and terms before every way of signing up", () => {
    const page = read("app/signup/page.tsx");
    expect(page.indexOf("<LegalConsent")).toBeLessThan(page.indexOf("<SocialAuthButtons"));
    expect(page).toContain("disabled={loading || !hasLegalConsent(consent)}");
    expect(read("components/legal/LegalConsent.tsx")).toContain("I am 18 or older");
  });
});
