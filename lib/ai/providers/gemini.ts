import { randomUUID } from "node:crypto";
import { geminiText, redactPii, GEMINI_FALLBACK_MODEL, GEMINI_PRIMARY_MODEL } from "@/lib/ai/gemini-text";
import type { RunJ10AIInput, RunJ10AIResult } from "./types";

const GEMINI_API_HOST = "https://generativelanguage.googleapis.com";
const GEMINI_API_VERSION = "v1beta";

export type GeminiModelId = string;

/** Saved agents may still name another provider's model or a Gemini model Google has retired. */
export function usableGeminiModel(model: string | null | undefined): string | null {
  const id = model?.trim().toLowerCase().replace(/\s+/g, "-");
  return id?.startsWith("gemini-") && !/^gemini-[12]\./.test(id) ? id : null;
}

export function getGeminiApiKey(): string | null {
  const key =
    process.env.GEMINI_API_KEY ??
    process.env.GOOGLE_AI_STUDIO_API_KEY ??
    process.env.GOOGLE_API_KEY;
  return key && key.trim() ? key.trim() : null;
}

export function selectGeminiModel(input: RunJ10AIInput): {
  model: GeminiModelId;
  displayName: string;
  reason: string;
  workload: "fast" | "standard" | "complex" | "critical";
} {
  const forced = usableGeminiModel(input.forceModel);
  const override = forced || usableGeminiModel(process.env.GEMINI_MODEL);
  if (override) {
    return {
      model: override,
      displayName: `Gemini (${override})`,
      reason: forced ? "Selected by governed model router." : "Configured via GEMINI_MODEL environment variable.",
      workload: "standard",
    };
  }

  // Workload routing based on task complexity
  switch (input.task) {
    case "sales_decision":
    case "executive_strategy":
    case "critical_decision":
    case "business_intelligence":
      return {
        model: GEMINI_PRIMARY_MODEL,
        displayName: `Gemini (${GEMINI_PRIMARY_MODEL})`,
        reason: "Complex business reasoning and multi-step evaluation.",
        workload: "complex",
      };

    case "crm_analysis":
    case "customer_support":
    case "automation_planning":
    case "summarization":
    case "content_generation":
    case "research":
    case "status_update":
    case "classification":
    case "data_extraction":
    case "simple_message":
    default:
      return {
        model: GEMINI_PRIMARY_MODEL,
        displayName: `Gemini (${GEMINI_PRIMARY_MODEL})`,
        reason: "Sub-second low-latency conversational response with verified business knowledge grounding.",
        workload: "fast",
      };
  }
}

export async function runGeminiAI(input: RunJ10AIInput): Promise<RunJ10AIResult> {
  const chosen = selectGeminiModel(input);
  try {
    return await requestGemini(input, chosen);
  } catch (error) {
    if (chosen.model === GEMINI_FALLBACK_MODEL || !getGeminiApiKey()) throw error;
    const backup = {
      ...chosen,
      model: GEMINI_FALLBACK_MODEL,
      displayName: `Gemini (${GEMINI_FALLBACK_MODEL})`,
      reason: `${chosen.model} was unavailable, so the backup model answered.`,
    };
    try {
      return await requestGemini(input, backup);
    } catch {
      // Both models can be overloaded for a moment; one more try usually succeeds.
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      return requestGemini(input, backup);
    }
  }
}

async function requestGemini(
  input: RunJ10AIInput,
  { model, displayName, reason, workload }: ReturnType<typeof selectGeminiModel>,
): Promise<RunJ10AIResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY or GOOGLE_AI_STUDIO_API_KEY is not configured. Google AI Studio live mode cannot start."
    );
  }

  const endpoint = new URL(
    `${GEMINI_API_HOST}/${GEMINI_API_VERSION}/models/${model}:generateContent`
  );

  const payload: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: [{ text: redactPii(input.input) }],
      },
    ],
    generationConfig: {
      temperature: input.temperature ?? 0.2,
      maxOutputTokens: input.maxOutputTokens ?? 2048,
    },
  };

  if (input.instructions?.trim()) {
    payload.system_instruction = {
      parts: [{ text: input.instructions.trim() }],
    };
  }

  const response = await fetch(endpoint.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    let errorMessage = `Google Gemini API error (status ${response.status}).`;
    try {
      const parsed = JSON.parse(errorText) as { error?: { message?: string } };
      if (parsed.error?.message) {
        errorMessage = `Gemini API: ${parsed.error.message}`;
      }
    } catch {}
    throw new Error(errorMessage);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string; thought?: boolean }>;
      };
      finishReason?: string;
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };

  const candidate = data.candidates?.[0];
  const text = geminiText(data);

  if (!text) {
    throw new Error("Google Gemini completed the request but returned no text content.");
  }

  const inputTokens = data.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
  const totalTokens = data.usageMetadata?.totalTokenCount ?? inputTokens + outputTokens;

  return {
    success: true,
    responseId: `gemini-${randomUUID()}`,
    text,
    provider: "gemini",
    model,
    displayModel: displayName,
    task: input.task,
    workload,
    reasoningEffort: workload === "complex" ? "high" : "none",
    reasoningMode: "standard",
    routingReason: reason,
    executionMode: "live",
    simulated: false,
    apiCalled: true,
    status: candidate?.finishReason ?? "STOP",
    estimatedCostUSD: 0.0, // Google AI Studio free tier
    usage: {
      inputTokens,
      outputTokens,
      totalTokens,
      reasoningTokens: 0,
    },
  };
}
