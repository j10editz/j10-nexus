import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selectGovernedModel } from "@/lib/governance/router";
import { getDefaultAgentVersion, savedVersionId } from "@/lib/governance/versions";
import { getJ10AIMode, runJ10AI } from "@/lib/ai/runtime";

const reply = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] });

describe("live AI", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("J10_AI_MODE", "development");
    vi.stubEnv("GEMINI_API_KEY", "key");
    vi.stubEnv("GEMINI_MODEL", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("J10_AI_PROVIDER", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("never gives sample answers on the live site", async () => {
    expect(getJ10AIMode()).toBe("live");
    for (const name of ["GEMINI_API_KEY", "GOOGLE_AI_STUDIO_API_KEY", "GOOGLE_API_KEY"]) vi.stubEnv(name, "");
    await expect(runJ10AI({ task: "customer_support", input: "hi" })).rejects.toThrow("No AI provider");
  });

  it("removes contact details and uses the backup model when the first is unavailable", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ error: { message: "busy" } }, { status: 503 }))
      .mockResolvedValueOnce(reply("ok"));
    vi.stubGlobal("fetch", request);
    const result = await runJ10AI({ task: "customer_support", input: "I am a@b.com, +1 555 123 4567" });
    expect(result).toMatchObject({ text: "ok", model: "gemini-3.5-flash-lite", simulated: false });
    const body = String(request.mock.calls[1][1].body);
    expect(body).not.toContain("a@b.com");
    expect(body).not.toContain("123 4567");
  });

  it.each(["auto", "GPT-5", "Claude", "gemini-2.5-pro"])("routes the saved model %s to one that works", (forceModel) => {
    const route = selectGovernedModel({ taskType: "general", forceModel });
    expect(route).toMatchObject({ primaryProvider: "gemini", primaryModel: "gemini-3.8-flash", fallbackProvider: "gemini" });
  });

  it("does not store the built-in agent version as a database id", () => {
    expect(savedVersionId(getDefaultAgentVersion("w", "a").id)).toBeNull();
    expect(savedVersionId("7f0c0c8e-0000-4000-8000-000000000000")).toBe("7f0c0c8e-0000-4000-8000-000000000000");
  });
});
