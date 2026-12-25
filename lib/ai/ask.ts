import "server-only";

import { redactPii } from "./gemini-text";
import { reportProblem } from "@/lib/health/problem-alert";

/** Both run on Cloudflare's free daily allowance. Cloudflare does not train on what we send. */
const MODELS = ["@cf/google/gemma-4-26b-a4b-it", "@cf/zai-org/glm-4.7-flash"];
const TIMEOUT_MS = 12_000;
/** Cloudflare's code for "the free allowance of today is used up". */
const ALLOWANCE_USED = 3036;

export interface Turn {
  role: "user" | "model";
  text: string;
}

export const aiConfigured = () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim());

interface Answer {
  choices?: { message?: { content?: string | null } }[];
  errors?: { code?: number }[];
  error?: { code?: number | string };
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/**
 * The only AI that may read customer messages. Null means no answer: the caller hands over to a person.
 * Never add Google Gemini's free plan here: its terms let Google read and train on the text.
 */
export async function askAI({ system, message, history = [] }: { system: string; message: string; history?: Turn[] }): Promise<string | null> {
  if (!aiConfigured()) return null;
  const account = process.env.CLOUDFLARE_ACCOUNT_ID!.trim();
  const messages = [
    { role: "system", content: system },
    ...history.map((turn) => ({ role: turn.role === "model" ? "assistant" : "user", content: redactPii(turn.text) })),
    { role: "user", content: redactPii(message) },
  ];
  for (const model of MODELS) {
    const started = Date.now();
    let failure: string;
    try {
      const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/v1/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN!.trim()}`, "Content-Type": "application/json" },
        // Thinking is on by default and would spend the free allowance on text nobody sees.
        body: JSON.stringify({ model, messages, temperature: 0.4, max_completion_tokens: 600, chat_template_kwargs: { enable_thinking: false } }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const data = (await response.json().catch(() => ({}))) as Answer;
      const text = data.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      if (response.ok && text) {
        console.log(JSON.stringify({ event: "ai_telemetry", model, latency_ms: Date.now() - started, status: "success", prompt_tokens: data.usage?.prompt_tokens ?? 0, candidate_tokens: data.usage?.completion_tokens ?? 0 }));
        return text;
      }
      const code = Number(data.errors?.[0]?.code ?? data.error?.code);
      if (code === ALLOWANCE_USED) {
        // The allowance is shared by all models, so the second one would fail too.
        await reportProblem("AI allowance", "Today's free Cloudflare AI allowance is used up. Bots hand questions to the team until midnight UTC.");
        return null;
      }
      failure = `HTTP ${response.status}${code ? ` code ${code}` : ""}`;
    } catch (error) {
      failure = error instanceof Error ? error.name : "unknown error";
    }
    console.log(JSON.stringify({ event: "ai_telemetry", model, latency_ms: Date.now() - started, status: "failure", error_type: failure }));
  }
  return null;
}
