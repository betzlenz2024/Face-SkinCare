import OpenAI from "openai";
import { OPENAI_MODEL, getOpenAI } from "@/lib/openai";

/** Ang unang na-verify na modelo. Idagdag lang pagkatapos i-verify. */
export const ALLOWED_OPENROUTER_MODELS = new Set(["deepseek/deepseek-v4.1-flash-1017"]);

export const OPENROUTER_DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash-1017";
const OPENROUTER_DEFAULT_BASE_URL = "https://openrouter.ai/api/v1";

export type ChatProvider = {
  name: "openrouter" | "openai";
  model: string;
  client: OpenAI;
  contextWindow: number;
  maxOutputTokens: number;
  reportsCost: boolean;
};

type UsageWithCost = {
  prompt_tokens?: number;
  completion_tokens?: number;
  cost?: number;
  completion_tokens_details?: { reasoning_tokens?: number };
};

/**
 * OpenRouter muna. Kung wala itong key, OpenAI — para hindi mabali ang
 * existing setup habang naglilipat. Kapag may OPENROUTER_MODEL na wala sa
 * allowlist, hindi ito tatanggapin: hindi tayo magpapadala sa model na hindi
 * na-verify ang presyo.
 */
export function getChatProvider(): ChatProvider {
  const key = process.env.OPENROUTER_API_KEY;

  if (key) {
    const model = process.env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL;
    if (!ALLOWED_OPENROUTER_MODELS.has(model)) {
      throw new Error(`OPENROUTER_MODEL is not in the verified allowlist: ${model}`);
    }
    return {
      name: "openrouter",
      model,
      client: new OpenAI({
        apiKey: key,
        baseURL: process.env.OPENROUTER_BASE_URL || OPENROUTER_DEFAULT_BASE_URL,
        defaultHeaders: { "X-Title": "Student AI" },
      }),
      contextWindow: Number(process.env.OPENROUTER_CONTEXT_WINDOW) || 1_000_000,
      maxOutputTokens: Number(process.env.OPENROUTER_MAX_OUTPUT_TOKENS) || 8192,
      reportsCost: true,
    };
  }

  return {
    name: "openai",
    model: OPENAI_MODEL,
    client: getOpenAI(),
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    reportsCost: false,
  };
}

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
