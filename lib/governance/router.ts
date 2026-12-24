/**
 * J10 NEXUS TIER 4 — GOVERNED MODEL ROUTER & FALLBACKS
 * Dynamic capability/cost optimization, budget-aware model tier downranking,
 * and zero-downtime multi-provider fallback chains.
 */

import type { BudgetUtilization } from "@/types/governance";
import { GEMINI_FALLBACK_MODEL, GEMINI_PRIMARY_MODEL } from "@/lib/ai/gemini-text";
import { usableGeminiModel } from "@/lib/ai/providers/gemini";
import { usableOpenAIModel } from "@/lib/ai/providers/openai";
import { getActiveAIProvider, getOpenAIApiKey } from "@/lib/ai/runtime";

export type GovernedWorkload = "fast" | "standard" | "complex" | "critical";

export interface ModelRouteDecision {
  primaryModel: string;
  primaryProvider: "openai" | "gemini" | "development";
  fallbackModel: string;
  fallbackProvider: "openai" | "gemini" | "development";
  workload: GovernedWorkload;
  reasoningEffort: "none" | "low" | "medium" | "high" | "max";
  downrankedForBudget: boolean;
  estimatedCostUsd: number;
  routingReason: string;
}

export function selectGovernedModel(input: {
  taskType: string;
  workload?: GovernedWorkload;
  budgetAllowance?: BudgetUtilization;
  promptLength?: number;
  forceModel?: string;
}): ModelRouteDecision {
  let workload: GovernedWorkload = input.workload || "standard";
  let downrankedForBudget = false;

  // Infer workload from taskType if not explicitly given
  if (!input.workload) {
    const norm = input.taskType.toLowerCase();
    if (norm.includes("triage") || norm.includes("classify") || norm.includes("extract")) {
      workload = "fast";
    } else if (norm.includes("strategy") || norm.includes("deal_closing") || norm.includes("legal") || norm.includes("architecture")) {
      workload = "complex";
    } else if (norm.includes("critical") || norm.includes("executive")) {
      workload = "critical";
    } else {
      workload = "standard";
    }
  }

  // Budget-aware downranking: if budget is >80% consumed, preserve operational continuity
  if (input.budgetAllowance && input.budgetAllowance.dailyUtilizationPercent > 80) {
    if (workload === "critical") {
      workload = "complex";
      downrankedForBudget = true;
    } else if (workload === "complex") {
      workload = "standard";
      downrankedForBudget = true;
    } else if (workload === "standard") {
      workload = "fast";
      downrankedForBudget = true;
    }
  }

  // Active provider detection
  const activeProvider = getActiveAIProvider();

  // Model selection matrix
  let primaryModel = "gpt-5.6-terra";
  let fallbackModel = GEMINI_PRIMARY_MODEL;
  let estimatedCostUsd = 0.05;
  let reasoningEffort: "none" | "low" | "medium" | "high" | "max" = "medium";
  let routingReason = `Routed to ${workload} tier.`;

  // "Automatic", unknown and retired names fall back to normal routing.
  const forceModel = usableGeminiModel(input.forceModel) ?? usableOpenAIModel(input.forceModel);

  if (forceModel) {
    primaryModel = forceModel;
    fallbackModel = GEMINI_PRIMARY_MODEL;
    routingReason = `Forced model override: ${forceModel}.`;
  } else {
    switch (workload) {
      case "fast":
        primaryModel = "gpt-5.6-luna";
        fallbackModel = GEMINI_FALLBACK_MODEL;
        estimatedCostUsd = 0.005;
        reasoningEffort = "none";
        routingReason = downrankedForBudget
          ? "Downranked to Fast Luna tier due to >80% daily budget utilization."
          : "Fast Tier: High-throughput, sub-second execution.";
        break;
      case "standard":
        primaryModel = "gpt-5.6-terra";
        fallbackModel = GEMINI_PRIMARY_MODEL;
        estimatedCostUsd = 0.04;
        reasoningEffort = "low";
        routingReason = downrankedForBudget
          ? "Downranked to Standard Terra tier due to budget limits."
          : "Standard Tier: Balanced cost and conversational precision.";
        break;
      case "complex":
        primaryModel = "gpt-5.6-sol";
        fallbackModel = GEMINI_PRIMARY_MODEL;
        estimatedCostUsd = 0.15;
        reasoningEffort = "high";
        routingReason = "Complex Tier: Frontier reasoning and deep tool planning.";
        break;
      case "critical":
        primaryModel = "gpt-5.6-sol";
        fallbackModel = GEMINI_PRIMARY_MODEL;
        estimatedCostUsd = 0.35;
        reasoningEffort = "max";
        routingReason = "Critical Tier: Maximum reasoning effort with zero tolerance for error.";
        break;
    }
  }

  // Provider assignment
  let primaryProvider: "openai" | "gemini" | "development" = "openai";
  let fallbackProvider: "openai" | "gemini" | "development" = "gemini";

  if (activeProvider === "development") {
    primaryProvider = "development";
    fallbackProvider = "development";
  } else if (activeProvider === "gemini") {
    primaryProvider = "gemini";
    const openAiModel = primaryModel.startsWith("gemini-") ? "gpt-5.6-terra" : primaryModel;
    primaryModel = primaryModel.startsWith("gemini-") ? primaryModel : fallbackModel;
    // Without an OpenAI key the backup is Google's lighter model.
    fallbackProvider = getOpenAIApiKey() ? "openai" : "gemini";
    fallbackModel = fallbackProvider === "openai" ? openAiModel : GEMINI_FALLBACK_MODEL;
  } else if (primaryModel.startsWith("gemini-")) {
    primaryModel = "gpt-5.6-terra";
  }

  return {
    primaryModel,
    primaryProvider,
    fallbackModel,
    fallbackProvider,
    workload,
    reasoningEffort,
    downrankedForBudget,
    estimatedCostUsd,
    routingReason,
  };
}
