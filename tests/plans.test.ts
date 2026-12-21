import { describe, expect, it } from "vitest";
import { TRIAL_FLAGS, normalizeFlags, toEntitlement } from "@/lib/plans";
import { estimateTokens, estimateMessagesTokens, trimHistory } from "@/lib/tokens";
import {
  ALLOWED_OPENROUTER_MODELS,
  estimatedUsdMicros,
  reasoningTokens,
  reportedUsdMicros,
} from "@/lib/openrouter";

describe("plan flags", () => {
  it("trial limits ang gamit kapag blangko o sira ang flags", () => {
    expect(normalizeFlags(null)).toEqual(TRIAL_FLAGS);
    expect(normalizeFlags({ max_chars: "abc" }).max_chars).toBe(TRIAL_FLAGS.max_chars);
  });

  it("hindi tinatanggap ang negatibong limit", () => {
    const flags = normalizeFlags({ max_chars: -5, max_output_tokens: 0, max_input_tokens: 10 });
    expect(flags.max_chars).toBe(TRIAL_FLAGS.max_chars);
    expect(flags.max_output_tokens).toBe(TRIAL_FLAGS.max_output_tokens);
    expect(flags.max_input_tokens).toBe(10);
  });

  it("unknown na plan code ay nagiging trial", () => {
    expect(toEntitlement({ plan_code: "enterprise" }).planCode).toBe("trial");
  });

  it("Pro ay 32,000 chars at report mode", () => {
    const plan = toEntitlement({
      plan_code: "pro",
      credits_total: 1200,
      price_php_centavos: 39900,
      flags: { max_chars: 32000, max_input_tokens: 32768, max_output_tokens: 8192, report: true },
    });
    expect(plan).toMatchObject({
      planCode: "pro",
      creditsTotal: 1200,
      pricePhpCentavos: 39900,
    });
    expect(plan.flags).toMatchObject({ max_chars: 32000, max_output_tokens: 8192, report: true });
  });
});

describe("token budget", () => {
  it("konserbatibo: mas mataas kaysa chars/4", () => {
    expect(estimateTokens("a".repeat(320))).toBe(100);
    expect(estimateTokens("a".repeat(400))).toBe(125);
  });

  it("kasama ang overhead kada message", () => {
    expect(estimateMessagesTokens([{ role: "user", content: "a".repeat(32) }])).toBe(14);
  });

  it("pinipili ang pinakabago at laging user ang huli", () => {
    const messages = [
      { role: "assistant", content: "a".repeat(1000) },
      { role: "user", content: "u".repeat(100) },
      { role: "assistant", content: "b".repeat(100) },
      { role: "user", content: "v".repeat(100) },
    ];
    const { messages: kept, dropped } = trimHistory(messages, 80);
    expect(kept[kept.length - 1].content.startsWith("v")).toBe(true);
    expect(kept[0].role).toBe("user");
    expect(dropped).toBeGreaterThan(0);
  });
});

describe("OpenRouter adapter", () => {
  it("allowlist lang ang tinatanggap", () => {
    expect(ALLOWED_OPENROUTER_MODELS.has("deepseek/deepseek-v4.1-flash-1017")).toBe(true);
    expect(ALLOWED_OPENROUTER_MODELS.has("openai/gpt-5")).toBe(false);
  });

  it("usage.cost ang panlibre kapag mayroon", () => {
    expect(reportedUsdMicros({ cost: 0.000806 })).toBe(806);
    expect(reportedUsdMicros({})).toBeNull();
    expect(reportedUsdMicros({ cost: -1 })).toBeNull();
  });

  it("fallback na tantya ay tugma sa spec", () => {
    // 1,000 in × $0.026 + 3,000 out × $0.26 = $0.000806
    expect(estimatedUsdMicros(0.026, 0.26, 1000, 3000)).toBe(806);
  });

  it("nababasa ang reasoning tokens", () => {
    expect(reasoningTokens({ completion_tokens_details: { reasoning_tokens: 42 } })).toBe(42);
    expect(reasoningTokens(null)).toBe(0);
  });
});
