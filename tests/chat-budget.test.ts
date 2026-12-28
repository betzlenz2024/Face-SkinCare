import { describe, expect, it } from "vitest";
import {
  TOOL_DEFINITION_TOKENS,
  addUsage,
  billableOutput,
  checkUserMessage,
  documentContextAllowance,
  emptyTotals,
  planChat,
} from "@/lib/chat-budget";
import { normalizeFlags, TRIAL_FLAGS } from "@/lib/plans";

const PRO = normalizeFlags({
  max_chars: 32000,
  max_input_tokens: 32768,
  max_output_tokens: 8192,
  report: true,
});

const provider = {
  providerContextWindow: 1_000_000,
  providerInputBudget: 24_000,
  providerMaxOutput: 8192,
};

describe("planChat", () => {
  it("sinusunod ang plan output cap", () => {
    const plan = planChat({ flags: TRIAL_FLAGS, systemTokens: 900, canSearch: false, ...provider });
    // 0048: 8,192 na ang trial, kapareho ng Pro.
    expect(plan.maxOutputTokens).toBe(8_192);
    expect(plan.maxChars).toBe(32_000);
  });

  it("hindi lalampas ang output sa natitirang context window", () => {
    const plan = planChat({
      flags: TRIAL_FLAGS,
      systemTokens: 900,
      canSearch: false,
      ...provider,
      providerContextWindow: 4_000,
    });
    expect(plan.maxOutputTokens).toBeLessThan(4_096);
    expect(plan.maxInputTokens + plan.maxOutputTokens).toBeLessThanOrEqual(4_000);
  });

  it("hindi lumalampas sa input budget ng plan", () => {
    const plan = planChat({ flags: PRO, systemTokens: 900, canSearch: false, ...provider });
    expect(plan.maxInputTokens).toBe(24_000); // mas mababa ang provider budget
    expect(plan.providerLimited).toBe(true);
  });

  it("nagbabawas ng system prompt at tool reserve sa history", () => {
    const withoutTools = planChat({ flags: PRO, systemTokens: 1_000, canSearch: false, ...provider });
    const withTools = planChat({ flags: PRO, systemTokens: 1_000, canSearch: true, ...provider });
    expect(withoutTools.historyBudget).toBe(23_000);
    expect(withTools.historyBudget).toBe(23_000 - TOOL_DEFINITION_TOKENS - 3_000);
  });

  it("hindi lalampas ang input at output sa context window", () => {
    const plan = planChat({
      flags: PRO,
      systemTokens: 500,
      canSearch: false,
      providerContextWindow: 4_000,
      providerInputBudget: 32_768,
      providerMaxOutput: 8_192,
    });
    expect(plan.maxOutputTokens).toBeGreaterThanOrEqual(128);
    expect(plan.maxInputTokens + plan.maxOutputTokens).toBeLessThanOrEqual(4_000);
  });

  it("hindi bumababa sa minimum ang output", () => {
    const plan = planChat({
      flags: TRIAL_FLAGS,
      systemTokens: 500,
      canSearch: false,
      providerContextWindow: 200,
      providerInputBudget: 100,
      providerMaxOutput: 8,
    });
    expect(plan.maxOutputTokens).toBeGreaterThanOrEqual(128);
    expect(plan.historyBudget).toBe(0);
  });
});

describe("checkUserMessage", () => {
  it("tumatanggap ng mensaheng pasok sa plan", () => {
    expect(checkUserMessage("hello", 2000)).toEqual({ ok: true });
  });

  it("tinatanggihan ang sobra sa character limit", () => {
    const result = checkUserMessage("x".repeat(2001), 2000);
    expect(result).toMatchObject({ ok: false, reason: "too_long", maxChars: 2000 });
  });

  it("hindi binibilang ang whitespace sa dulo", () => {
    expect(checkUserMessage(`${"x".repeat(2000)}   \n`, 2000)).toEqual({ ok: true });
  });

  it("tinatanggihan ang walang laman", () => {
    expect(checkUserMessage("   ", 2000)).toMatchObject({ ok: false, reason: "empty" });
  });
});

describe("documentContextAllowance", () => {
  it("uses the shared conservative token estimate while reserving room for the question", () => {
    expect(documentContextAllowance(1_000, "x".repeat(800))).toBe(350);
  });

  it("does not create negative attachment space when the question uses the budget", () => {
    expect(documentContextAllowance(500, "x".repeat(400))).toBe(0);
  });
});

describe("addUsage", () => {
  it("nagsasama ng lahat ng model call sa isang request", () => {
    let totals = emptyTotals();
    totals = addUsage(totals, { prompt_tokens: 100, completion_tokens: 50, cost: 0.0004 }, 0);
    totals = addUsage(totals, { prompt_tokens: 300, completion_tokens: 20, cost: 0.0002 }, 0);

    expect(totals.input).toBe(400);
    expect(totals.output).toBe(70);
    expect(totals.calls).toBe(2);
    expect(totals.usdMicros).toBe(600);
  });

  it("kasama ang reasoning tokens sa billable output", () => {
    const totals = addUsage(
      emptyTotals(),
      { prompt_tokens: 10, completion_tokens: 20, completion_tokens_details: { reasoning_tokens: 300 } },
      0,
    );
    expect(totals.reasoning).toBe(300);
    expect(billableOutput(totals)).toBe(320);
  });

  it("gumagamit ng tantiya kapag walang usage", () => {
    const totals = addUsage(emptyTotals(), null, 777);
    expect(totals.input).toBe(777);
    expect(totals.output).toBe(0);
    expect(totals.usdMicros).toBeNull();
  });
});
