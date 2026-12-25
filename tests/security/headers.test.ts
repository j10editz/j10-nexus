import { describe, expect, it } from "vitest";
import { securityHeaders } from "../../lib/security/headers";

const [pages, embed, chat] = securityHeaders({ supabaseUrl: "https://abc.supabase.co" });
const value = (rule: typeof pages, key: string) => rule.headers.find((header) => header.key === key)?.value ?? "";

describe("security headers", () => {
  it("stops other sites from framing the app, but lets a business embed its own page", () => {
    expect(value(pages, "Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(value(pages, "X-Frame-Options")).toBe("DENY");
    expect(value(embed, "Content-Security-Policy")).toContain("frame-ancestors *");
    expect(value(embed, "X-Frame-Options")).toBe("");
    expect(chat.source).toBe("/chat/:path*");
    expect(value(chat, "Content-Security-Policy")).toContain("frame-ancestors *");
    expect(pages.source).toContain("(?!site/|chat/)");
  });

  it("forces HTTPS and never allows eval in production", () => {
    expect(value(pages, "Strict-Transport-Security")).toContain("max-age=63072000");
    expect(value(pages, "Content-Security-Policy")).not.toContain("unsafe-eval");
    expect(value(pages, "Content-Security-Policy")).toContain("wss://abc.supabase.co");
  });

  it("survives a malformed Supabase address", () => {
    expect(() => securityHeaders({ supabaseUrl: "not a url" })).not.toThrow();
  });
});
