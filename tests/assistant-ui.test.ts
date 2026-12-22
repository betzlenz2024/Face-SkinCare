import { describe, expect, it } from "vitest";
import { creditsLevel, shouldShowCharCounter, shouldShowSend } from "@/lib/assistant-ui";

describe("shouldShowSend", () => {
  it("tinatago ang send habang blangko", () => {
    expect(shouldShowSend("")).toBe(false);
    expect(shouldShowSend("   \n\t ")).toBe(false);
  });

  it("lumalabas kapag may naisulat na", () => {
    expect(shouldShowSend("a")).toBe(true);
    expect(shouldShowSend("  tanong  ")).toBe(true);
  });
});

describe("creditsLevel", () => {
  it("empty kapag wala nang credits", () => {
    expect(creditsLevel(0, 1_200)).toBe("empty");
    expect(creditsLevel(-3, 1_200)).toBe("empty");
  });

  it("low kapag 5% o mas mababa ang natitira", () => {
    expect(creditsLevel(60, 1_200)).toBe("low");
    expect(creditsLevel(5, null)).toBe("low");
  });

  it("ok kapag sapat pa", () => {
    expect(creditsLevel(61, 1_200)).toBe("ok");
    expect(creditsLevel(6, null)).toBe("ok");
  });
});

describe("shouldShowCharCounter", () => {
  it("hindi lumalabas sa normal na haba", () => {
    expect(shouldShowCharCounter(10, 32_000)).toBe(false);
  });

  it("lumalabas kapag malapit na sa limit", () => {
    expect(shouldShowCharCounter(29_000, 32_000)).toBe(true);
    expect(shouldShowCharCounter(32_001, 32_000)).toBe(true);
  });

  it("walang counter kapag walang limit", () => {
    expect(shouldShowCharCounter(10, null)).toBe(false);
  });
});
