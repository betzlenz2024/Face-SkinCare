import type { PlanFlags } from "@/lib/plans";
import { estimateTokens } from "@/lib/tokens";

/** Ang schema ng `web_search` tool; kasama ito sa input ng provider. */
export const TOOL_DEFINITION_TOKENS = 220;
/** Sagot ng Brave na isinasama sa conversation, kada tool round. */
export const TOOL_RESULT_RESERVE_TOKENS = 1_500;
export const MAX_TOOL_ROUNDS = 2;
/** Kahit pinakamaliit na plano, may silid pa rin para sa isang sagot. */
export const MIN_OUTPUT_TOKENS = 128;
/** Room for attachment labels and message framing after the user's question. */
export const DOCUMENT_CONTEXT_RESERVE_TOKENS = 400;

/**
 * Reserve room for the latest question and attachment framing before retrieval.
 * Older conversation turns are trimmed after documents have been selected.
 */
export function documentContextAllowance(historyBudget: number, latestQuestion: string): number {
  return Math.max(
    0,
    historyBudget - estimateTokens(latestQuestion) - DOCUMENT_CONTEXT_RESERVE_TOKENS,
  );
}

export type ChatPlan = {
  /** Pinakamahabang mensahe ng user, mula sa plan flags. */
  maxChars: number;
  /** Kabuuang input tokens na pinapayagan (system + tools + history). */
  maxInputTokens: number;
  /** `max_tokens` na ipinapadala sa provider. */
  maxOutputTokens: number;
  /** Natitira para sa conversation history pagkatapos ng system at tools. */
  historyBudget: number;
  /** True kapag pinutol ng provider budget, hindi ng plan. */
  providerLimited: boolean;
};

/**
 * Pinagsasama ang tatlong hangganan: plan flags, provider context window, at
 * provider input budget. Ang mas mababa ang sinusunod para hindi lumampas
 * kahit isa.
 */
export function planChat({
  flags,
  systemTokens,
  providerContextWindow,
  providerInputBudget,
  providerMaxOutput,
  canSearch,
}: {
  flags: PlanFlags;
  systemTokens: number;
  providerContextWindow: number;
  providerInputBudget: number;
  providerMaxOutput: number;
  canSearch: boolean;
}): ChatPlan {
  // Ang sagot ay dapat kasya kasama ang system prompt sa context window.
  const inputFloor = systemTokens + MIN_OUTPUT_TOKENS;
  const maxOutputTokens = Math.max(
    MIN_OUTPUT_TOKENS,
    Math.min(flags.max_output_tokens, providerMaxOutput, providerContextWindow - inputFloor),
  );

  const toolOverhead = canSearch
    ? TOOL_DEFINITION_TOKENS + TOOL_RESULT_RESERVE_TOKENS * MAX_TOOL_ROUNDS
    : 0;

  const planCap = flags.max_input_tokens;
  const providerCap = Math.max(0, providerContextWindow - maxOutputTokens);
  const inputBudget = Math.min(planCap, providerInputBudget, providerCap);

  return {
    maxChars: flags.max_chars,
    maxInputTokens: inputBudget,
    maxOutputTokens,
    historyBudget: Math.max(0, inputBudget - systemTokens - toolOverhead),
    providerLimited: inputBudget < planCap,
  };
}

export type MessageCheck =
  | { ok: true }
  | { ok: false; reason: "empty" | "too_long"; length: number; maxChars: number };

/**
 * Ang character limit ay para sa **mensahe ng user** lang. Ang lumang sagot ng
 * assistant ay maaaring mas mahaba — hindi iyon dahilan para tanggihan ang
 * susunod na tanong.
 */
export function checkUserMessage(content: string, maxChars: number): MessageCheck {
  const length = content.trim().length;
  if (length === 0) return { ok: false, reason: "empty", length, maxChars };
  if (length > maxChars) return { ok: false, reason: "too_long", length, maxChars };
  return { ok: true };
}

export type TokenTotals = {
  input: number;
  output: number;
  reasoning: number;
  usdMicros: number | null;
  calls: number;
};

type UsageLike = {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  completion_tokens_details?: { reasoning_tokens?: number | null } | null;
  cost?: number | null;
} | null | undefined;

/**
 * Isang tumpok na tantiya kapag walang usage ang provider. Sa streaming, ang
 * usage ay dumarating sa huling chunk lang — kung wala talaga, tantiyahin ang
 * output mula sa haba ng na-generate na text.
 */
export function addUsage(
  totals: TokenTotals,
  usage: UsageLike,
  fallbackInput: number,
  fallbackOutput = 0,
): TokenTotals {
  const input = usage?.prompt_tokens ?? fallbackInput;
  const output = usage?.completion_tokens ?? fallbackOutput;
  const reasoning = usage?.completion_tokens_details?.reasoning_tokens ?? 0;
  const cost = typeof usage?.cost === "number" ? usage.cost : null;

  return {
    input: totals.input + Math.max(0, input),
    output: totals.output + Math.max(0, output),
    reasoning: totals.reasoning + Math.max(0, reasoning),
    usdMicros:
      cost === null ? totals.usdMicros : (totals.usdMicros ?? 0) + Math.round(cost * 1_000_000),
    calls: totals.calls + 1,
  };
}

export function emptyTotals(): TokenTotals {
  return { input: 0, output: 0, reasoning: 0, usdMicros: null, calls: 0 };
}

/** Kasama ang reasoning tokens sa binabayarang output. */
export function billableOutput(totals: TokenTotals): number {
  return totals.output + totals.reasoning;
}

export function promptTokensOf(system: string, toolTokens = 0): number {
  return estimateTokens(system) + toolTokens;
}
