import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { callbackReasonMessage, classifyCallbackError } from "@/lib/auth/callback-reason";

const visit = (path: string) => middleware(new NextRequest(`https://example.test${path}`));

describe("failed sign-in", () => {
  it.each(["/login?error=auth_callback_failed&reason=session", "/reset-password?error=expired"])(
    "shows %s instead of redirecting forever",
    async (path) => expect((await visit(path)).headers.get("location")).toBeNull(),
  );

  it.each(["/?error=server_error", "/login?error=access_denied", "/login?error=auth_callback_failed&code=abc"])(
    "still sends provider responses at %s to the callback",
    async (path) => expect((await visit(path)).headers.get("location")).toContain("/auth/callback?"),
  );

  it("maps provider errors to fixed reasons", () => {
    expect(classifyCallbackError("server_error", "unexpected_failure", "Unable to exchange external code: 4/0A")).toBe("provider_exchange");
    expect(classifyCallbackError("server_error", null, "Database error saving new user")).toBe("account_save");
    expect(classifyCallbackError("access_denied", "otp_expired", null)).toBe("expired");
    expect(classifyCallbackError("access_denied")).toBe("cancelled");
    expect(callbackReasonMessage("<script>")).toContain("unknown");
    expect(callbackReasonMessage("toString")).toContain("unknown");
  });
});
