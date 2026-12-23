import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owners: [] as Array<{ id: string; workspace_id: string }>,
  filters: [] as unknown[][],
  instagram: vi.fn(async () => ({ threadId: "t" })),
  shopify: vi.fn(async () => ({ jobEnqueued: true })),
}));

vi.mock("@/lib/omnichannel/dispatcher", () => ({
  dispatchInstagramInboundMessage: mocks.instagram,
  dispatchShopifyOrderEvent: mocks.shopify,
}));
vi.mock("@/lib/integrations/webhooks/service-client", () => ({
  createWebhookServiceClient: () => {
    const query = {
      select: () => query,
      eq: (...args: unknown[]) => (mocks.filters.push(args), query),
      limit: async () => ({ data: mocks.owners, error: null }),
    };
    return { from: () => query };
  },
}));

import { POST as instagram } from "@/app/api/webhooks/instagram/messages/route";
import { POST as shopify } from "@/app/api/webhooks/shopify/orders/route";
import { POST as stripe } from "@/app/api/webhooks/stripe/route";
import { hmacSha256Base64, hmacSha256Hex } from "@/lib/integrations/webhooks/crypto";

const routes = [
  {
    name: "instagram",
    post: instagram,
    dispatch: mocks.instagram,
    account: "page_1",
    body: JSON.stringify({ entry: [{ messaging: [{ sender: { id: "u" }, recipient: { id: "page_1" }, message: { mid: "m", text: "hi" } }] }] }),
    header: "x-hub-signature-256",
    sign: (body: string) => `sha256=${hmacSha256Hex("s", body)}`,
    env: ["META_INSTAGRAM_APP_SECRET", "META_APP_SECRET"],
  },
  {
    name: "shopify",
    post: shopify,
    dispatch: mocks.shopify,
    account: "shop.myshopify.com",
    body: JSON.stringify({ id: 1, email: "a@example.com" }),
    header: "x-shopify-hmac-sha256",
    sign: (body: string) => hmacSha256Base64("s", body),
    env: ["SHOPIFY_WEBHOOK_SIGNING_SECRET", "SHOPIFY_API_SECRET"],
  },
];

describe.each(routes)("$name webhook", (route) => {
  const send = (signature?: string) =>
    route.post(new Request("https://j10.test/hook", {
      method: "POST",
      headers: { "x-shopify-shop-domain": "Shop.myshopify.com", ...(signature ? { [route.header]: signature } : {}) },
      body: route.body,
    }));
  const configure = (secret: string) => {
    route.env.forEach((name) => vi.stubEnv(name, ""));
    vi.stubEnv(route.env[0], secret);
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    mocks.owners = [];
    mocks.filters = [];
  });

  it("routes a signed event to the workspace that owns the account", async () => {
    configure("s");
    mocks.owners = [{ id: "int_b", workspace_id: "ws_b" }];
    expect((await send(route.sign(route.body))).status).toBe(200);
    expect(mocks.filters).toContainEqual(["external_account_id", route.account]);
    expect(route.dispatch).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ workspaceId: "ws_b" }));
  });

  it.each([
    ["no configured secret", "", () => route.sign(route.body), 1, 503],
    ["a missing signature", "s", () => undefined, 1, 401],
    ["a wrong signature", "s", () => route.sign("tampered"), 1, 401],
    ["an unknown account", "s", () => route.sign(route.body), 0, 404],
    ["an account claimed twice", "s", () => route.sign(route.body), 2, 404],
  ])("rejects %s", async (_, secret, signature, owners, status) => {
    configure(secret);
    mocks.owners = Array.from({ length: owners }, (_, i) => ({ id: `${i}`, workspace_id: `${i}` }));
    expect((await send(signature())).status).toBe(status);
    expect(route.dispatch).not.toHaveBeenCalled();
  });
});

it("Stripe refuses events when no webhook secret is configured", async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  vi.stubEnv("J10_AI_MODE", "development");
  const response = await stripe(new Request("https://j10.test/hook", { method: "POST", body: "{}" }));
  expect(response.status).toBe(500);
  vi.unstubAllEnvs();
});
