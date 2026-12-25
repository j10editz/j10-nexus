import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { askAI } from "@/lib/ai/ask";

const call = vi.fn();
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const answer = (content: string) => reply(200, { choices: [{ message: { content } }] });

describe("the AI that answers customers", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", call);
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "acc");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "tok");
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    call.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("asks Cloudflare, with contact details removed and thinking off", async () => {
    call.mockResolvedValueOnce(answer("We open at 9."));
    expect(await askAI({ system: "S", message: "call me at 305-555-0100", history: [{ role: "user", text: "ana@example.com" }, { role: "model", text: "Hi" }] })).toBe("We open at 9.");
    const [url, init] = call.mock.calls[0];
    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/acc/ai/v1/chat/completions");
    expect(init.body).not.toMatch(/0100|ana@/);
    expect(JSON.parse(init.body)).toMatchObject({ chat_template_kwargs: { enable_thinking: false }, messages: [{ role: "system" }, { role: "user" }, { role: "assistant" }, { role: "user" }] });
  });

  it("tries the second model after a failure or an empty answer", async () => {
    call.mockResolvedValueOnce(reply(429, { errors: [{ code: 3040 }] })).mockResolvedValueOnce(answer("Hello"));
    expect(await askAI({ system: "S", message: "hi" })).toBe("Hello");
    call.mockReset();
    call.mockResolvedValueOnce(answer("")).mockRejectedValueOnce(new Error("down"));
    expect(await askAI({ system: "S", message: "hi" })).toBeNull();
    expect(call).toHaveBeenCalledTimes(2);
  });

  it("stops when the free allowance is used up, and does nothing without keys", async () => {
    call.mockResolvedValueOnce(reply(429, { errors: [{ code: 3036 }] }));
    expect(await askAI({ system: "S", message: "hi" })).toBeNull();
    expect(call).toHaveBeenCalledTimes(1);
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "");
    expect(await askAI({ system: "S", message: "hi" })).toBeNull();
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("never lets a customer path reach Gemini again", () => {
    for (const file of ["lib/ai/telegram-assistant.ts", "lib/ai/whatsapp-assistant.ts", "lib/sms/receptionist.ts", "app/api/bot/test/route.ts", "app/api/assistant/route.ts", "lib/ai/ask.ts"]) {
      expect(readFileSync(file, "utf8")).not.toMatch(/generativelanguage|GEMINI_API_KEY|runJ10AI/);
    }
  });
});
