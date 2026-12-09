import { describe, expect, it } from "vitest";
import { pendingRoutineStepCount, shouldSendReminder } from "@/lib/push-reminder";

describe("pendingRoutineStepCount", () => {
  it("counts only steps that are not checked off", () => {
    expect(
      pendingRoutineStepCount(
        "morning",
        ["Cleanse", { step: "Protect", product: "SPF" }],
        ["morning-0"],
      ),
    ).toBe(1);
  });

  it("supports legacy routines and returns zero when all steps are done", () => {
    expect(pendingRoutineStepCount("evening", ["Cleanse", "Moisturize"], ["evening-0", "evening-1"])).toBe(0);
  });

  it("does not count malformed or empty routine items", () => {
    expect(pendingRoutineStepCount("morning", ["", { step: "", product: "" }], [])).toBe(0);
  });
});

describe("shouldSendReminder", () => {
  it("allows a different period on the same day", () => {
    expect(shouldSendReminder("2026-12-09", "morning", "2026-12-09", "evening")).toBe(true);
  });

  it("blocks the same period on the same day", () => {
    expect(shouldSendReminder("2026-12-09", "evening", "2026-12-09", "evening")).toBe(false);
  });
});
