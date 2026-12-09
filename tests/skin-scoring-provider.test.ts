import { afterEach, describe, expect, it, vi } from "vitest";
import { getSkinScoringProvider } from "@/lib/skin-scoring-provider";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getSkinScoringProvider", () => {
  it("defaults to Perfect Corp when the environment variable is empty", () => {
    vi.stubEnv("SKIN_SCORING_PROVIDER", "");
    expect(getSkinScoringProvider()).toBe("perfectcorp");
  });

  it("accepts the two supported providers", () => {
    expect(getSkinScoringProvider("perfectcorp")).toBe("perfectcorp");
    expect(getSkinScoringProvider("openai")).toBe("openai");
  });

  it("normalizes whitespace and case", () => {
    expect(getSkinScoringProvider(" OPENAI ")).toBe("openai");
  });

  it("rejects unsupported providers", () => {
    expect(() => getSkinScoringProvider("other"))
      .toThrow("SKIN_SCORING_PROVIDER must be either 'perfectcorp' or 'openai'.");
  });
});
