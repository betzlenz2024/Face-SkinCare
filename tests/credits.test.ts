import { describe, expect, it } from "vitest";
import { planLabel } from "@/lib/credits";

describe("planLabel", () => {
  it("kilalang plan codes", () => {
    expect(planLabel("trial")).toBe("Trial");
    expect(planLabel("basic")).toBe("Basic");
    expect(planLabel("plus")).toBe("Plus");
    expect(planLabel("pro")).toBe("Pro");
  });

  it("hindi kilala: ipakita ang code mismo", () => {
    expect(planLabel("promo-2026")).toBe("promo-2026");
  });

  it("wala: gitling", () => {
    expect(planLabel(null)).toBe("—");
  });
});
