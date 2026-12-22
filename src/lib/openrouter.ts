/** Ang unang na-verify na modelo. Idagdag lang pagkatapos i-verify. */
export const ALLOWED_OPENROUTER_MODELS = new Set(["deepseek/deepseek-v4.1-flash-1017"]);

export const OPENROUTER_DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash-1017";
export const OPENROUTER_DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

type UsageWithCost = {
  prompt_tokens?: number;
  completion_tokens?: number;
  cost?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
};

/** Ang provider ang may huling salita sa gastos kapag may usage.cost. */
export function reportedUsdMicros(usage: unknown): number | null {
  const cost = (usage as UsageWithCost | undefined)?.cost;
  if (typeof cost !== "number" || !Number.isFinite(cost) || cost < 0) return null;
  return Math.round(cost * 1_000_000);
}

export function estimatedUsdMicros(
  inputUsdPerMtok: number,
  outputUsdPerMtok: number,
  inputTokens: number,
  outputTokens: number,
): number {
  const usd = (inputTokens * inputUsdPerMtok + outputTokens * outputUsdPerMtok) / 1_000_000;
  return Math.round(usd * 1_000_000);
}

export function reasoningTokens(usage: unknown): number {
  const value = (usage as UsageWithCost | undefined)?.completion_tokens_details?.reasoning_tokens;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Walang fallback sa mas mahal na modelo; isang provider lang. */
export const OPENROUTER_ROUTING = { allow_fallbacks: false } as const;
