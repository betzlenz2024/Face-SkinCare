import type OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import { OPENAI_MODEL } from "@/lib/openai";
import { analyzeWithOpenAI } from "@/lib/openai-skin-scoring";
import { SKIN_METRIC_TYPES } from "@/lib/skin-scoring-provider";

function mockClient(scores: Record<string, unknown>) {
  const create = vi.fn().mockResolvedValue({
    choices: [{ message: { content: JSON.stringify(scores) } }],
  });
  const client = { chat: { completions: { create } } } as unknown as OpenAI;
  return { client, create };
}

function validScores() {
  return Object.fromEntries(SKIN_METRIC_TYPES.map((type, index) => [type, 60 + index]));
}

describe("analyzeWithOpenAI", () => {
  it("returns all nine shared metrics with numeric scores and no overlays", async () => {
    const scores = validScores();
    const { client, create } = mockClient(scores);
    const metrics = await analyzeWithOpenAI("data:image/jpeg;base64,ZmFrZQ==", client);

    expect(metrics.map((metric) => metric.type)).toEqual([...SKIN_METRIC_TYPES]);
    expect(metrics).toEqual(SKIN_METRIC_TYPES.map((type) => ({
      type,
      ui_score: scores[type] as number,
      raw_score: scores[type] as number,
      mask_urls: [],
    })));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        model: OPENAI_MODEL,
        response_format: expect.objectContaining({ type: "json_schema" }),
      }),
      { timeout: 25_000, maxRetries: 0 },
    );
  });

  it.each([
    ["a missing metric", Object.fromEntries(SKIN_METRIC_TYPES.slice(1).map((type) => [type, 50]))],
    ["a score below 1", { ...validScores(), acne: 0 }],
    ["a score above 100", { ...validScores(), acne: 101 }],
    ["a non-numeric score", { ...validScores(), acne: "high" }],
  ])("rejects %s", async (_label, scores) => {
    const { client } = mockClient(scores as Record<string, unknown>);
    await expect(analyzeWithOpenAI("data:image/jpeg;base64,ZmFrZQ==", client)).rejects.toThrow();
  });

  it("rejects a response without JSON content", async () => {
    const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: null } }] });
    const client = { chat: { completions: { create } } } as unknown as OpenAI;
    await expect(analyzeWithOpenAI("data:image/jpeg;base64,ZmFrZQ==", client))
      .rejects.toThrow("OpenAI did not return skin scores.");
  });
});
