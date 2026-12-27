import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const EVENTS = "https://www.googleapis.com/auth/calendar.events";
const FREEBUSY = "https://www.googleapis.com/auth/calendar.events.freebusy";

const mocks = vi.hoisted(() => ({
  store: vi.fn(),
  status: vi.fn(),
  scopes: [] as string[],
  admin: { client: "admin" },
  member: { from: () => ({ update: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }) }) },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ createAdminSupabaseClient: () => mocks.admin }));
vi.mock("@/lib/integrations/api", () => ({
  createIntegrationApiClient: async () => mocks.member,
  getAuthenticatedIntegrationUser: async () => ({ id: "second-admin" }),
  loadMemberIntegration: async () => ({ id: "conn", workspaceId: "ws", providerId: "google-calendar", status: "pending" }),
  integrationApiErrorResponse: vi.fn(),
  writeIntegrationActivity: vi.fn(),
}));
vi.mock("@/lib/integrations/database", () => ({ updateIntegrationConnectionStatus: mocks.status }));
vi.mock("@/lib/integrations/oauth/provider-client", () => ({
  resolveIntegrationOAuthProviderRuntime: () => ({ definition: { scopes: [EVENTS, FREEBUSY] } }),
  exchangeIntegrationOAuthAuthorizationCode: async () => ({ scopes: mocks.scopes, refreshToken: "r", expiresAt: null }),
}));
vi.mock("@/lib/integrations/oauth/state", () => ({
  assertIntegrationOAuthState: vi.fn(),
  createClearedIntegrationOAuthTransactionCookie: () => ({ name: "c", value: "", path: "/", maxAge: 0 }),
  openIntegrationOAuthTransaction: () => ({
    userId: "second-admin", connectionId: "conn", providerId: "google-calendar", returnTo: "/dashboard/connections", codeVerifier: "v",
  }),
}));
vi.mock("@/lib/integrations/oauth/token-lifecycle", () => ({
  IntegrationOAuthTokenError: class extends Error {},
  storeIntegrationOAuthTokenSet: mocks.store,
}));

import { INTEGRATION_OAUTH_COOKIE_NAME } from "@/types/integration-oauth";
import { GET } from "@/app/api/integrations/oauth/callback/route";

async function comeBack(scopes: string[]) {
  mocks.scopes = scopes;
  const response = await GET(new NextRequest("https://j10.test/api/integrations/oauth/callback?state=s&code=c", {
    headers: { cookie: `${INTEGRATION_OAUTH_COOKIE_NAME}=sealed` },
  }));
  return new URL(response.headers.get("location")!).searchParams;
}

describe("coming back from Google", () => {
  beforeEach(() => vi.clearAllMocks());

  it("saves the permission with the server client, so any admin can reconnect", async () => {
    const result = await comeBack(["openid", EVENTS, FREEBUSY]);
    expect(result.get("integration_oauth")).toBe("success");
    expect(mocks.store).toHaveBeenCalledWith(mocks.admin, "ws", "conn", expect.anything());
  });

  it("is not connected when a permission was left unticked", async () => {
    const result = await comeBack([EVENTS]);
    expect(result.get("integration_oauth_code")).toBe("INTEGRATION_OAUTH_PERMISSION_MISSING");
    expect(mocks.store).not.toHaveBeenCalled();
    expect(mocks.status).toHaveBeenCalledWith(mocks.member, expect.anything(), "conn", expect.objectContaining({ status: "error" }));
  });
});
