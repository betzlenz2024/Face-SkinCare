import { describe, expect, it } from "vitest";
import { normalizeRoutine, routineStepLabel } from "@/lib/routine";
import { reportDigest } from "@/lib/report-digest";
import type { SkinReportData } from "@/lib/types";

describe("normalizeRoutine — lumang string[]", () => {
  it("ginagawang step ang bawat string", () => {
    const out = normalizeRoutine(["Maghilamos", "Mag-moisturizer"]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ step: "", product: "Maghilamos", ingredient: null, frequency: null });
  });

  it("hindi nag-crash sa null o undefined", () => {
    expect(normalizeRoutine(null)).toEqual([]);
    expect(normalizeRoutine(undefined)).toEqual([]);
  });

  it("tinatanggal ang blangkong string", () => {
    expect(normalizeRoutine(["", "   "])).toEqual([]);
  });
});

describe("normalizeRoutine — bagong structured", () => {
  it("kinukuha lahat ng field", () => {
    const out = normalizeRoutine([
      { step: "Cleanse", product: "gentle gel cleanser", ingredient: null, frequency: "twice daily" },
    ]);
    expect(out[0]).toEqual({
      step: "Cleanse",
      product: "gentle gel cleanser",
      ingredient: null,
      frequency: "twice daily",
    });
  });

  it("null at blangko → null, hindi empty string", () => {
    const out = normalizeRoutine([{ step: "Treat", product: "niacinamide serum", ingredient: "  ", frequency: null }]);
    expect(out[0].ingredient).toBeNull();
    expect(out[0].frequency).toBeNull();
  });

  it("kung step lang ang meron, ito na rin ang product", () => {
    const out = normalizeRoutine([{ step: "Cleanse", product: "" }]);
    expect(out[0].product).toBe("Cleanse");
  });

  it("hinahalo ang luma at bago sa isang listahan", () => {
    const out = normalizeRoutine(["Maghilamos", { step: "Treat", product: "retinol", frequency: "2x per week" }]);
    expect(out).toHaveLength(2);
    expect(out[1].frequency).toBe("2x per week");
  });

  it("tinatanggal ang walang laman na object", () => {
    expect(normalizeRoutine([{ step: "", product: "" }])).toEqual([]);
  });
});

describe("routineStepLabel", () => {
  it("step — product (frequency)", () => {
    expect(routineStepLabel({ step: "Treat", product: "retinol", frequency: "2x per week" })).toBe(
      "Treat — retinol (2x per week)",
    );
  });

  it("walang frequency", () => {
    expect(routineStepLabel({ step: "Cleanse", product: "gel cleanser" })).toBe("Cleanse — gel cleanser");
  });

  it("legacy: product lang", () => {
    expect(routineStepLabel({ step: "", product: "Maghilamos" })).toBe("Maghilamos");
  });

  it("hindi inuulit kung pareho ang step at product", () => {
    expect(routineStepLabel({ step: "Cleanse", product: "Cleanse" })).toBe("Cleanse");
  });
});

describe("reportDigest — lumang ulat ay hindi [object Object]", () => {
  const base: SkinReportData = {
    overall_summary: "s",
    skin_type_guess: "oily",
    areas: [],
    characteristics: [],
    recommendations: [],
    morning_routine: ["Maghilamos", "Mag-SPF"],
    evening_routine: [],
    disclaimer: "d",
  };

  it("lumang string[] ay nababasa pa rin", () => {
    const text = reportDigest(base);
    expect(text).toContain("Morning: Maghilamos → Mag-SPF");
    expect(text).not.toContain("[object Object]");
  });

  it("bagong structured ay may frequency", () => {
    const text = reportDigest({
      ...base,
      morning_routine: [{ step: "Cleanse", product: "gel cleanser", frequency: "twice daily" }],
    });
    expect(text).toContain("Morning: Cleanse — gel cleanser (twice daily)");
    expect(text).not.toContain("[object Object]");
  });
});
