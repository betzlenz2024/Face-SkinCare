import { describe, expect, it } from "vitest";
import { compareScans, scanQualityAverage } from "@/lib/progress-comparison";
import type { SkinReportData } from "@/lib/types";

const base: SkinReportData = {
  overall_summary: "",
  skin_type_guess: "",
  areas: [],
  characteristics: [],
  recommendations: [],
  morning_routine: [],
  evening_routine: [],
  disclaimer: "",
};

function report(name: string, severity: "mild" | "moderate" | "noticeable", confidence = 0.9): SkinReportData {
  return {
    ...base,
    characteristics: [{ name, severity, confidence }],
  };
}

describe("compareScans", () => {
  it("detects a lower weighted estimate as improving", () => {
    const result = compareScans(report("acne", "moderate"), report("acne", "noticeable"));
    expect(result.direction).toBe("improving");
    expect(result.improved).toBe(1);
  });

  it("detects a higher weighted estimate as worsening", () => {
    const result = compareScans(report("pores", "noticeable"), report("pores", "mild"));
    expect(result.direction).toBe("worsening");
    expect(result.worsened).toBe(1);
  });

  it("does not treat low confidence as a real trend", () => {
    const result = compareScans(report("texture", "mild", 0.5), report("texture", "noticeable", 0.9));
    expect(result.direction).toBe("uncertain");
    expect(result.uncertain).toBe(1);
  });
});

describe("scanQualityAverage", () => {
  it("averages available scan quality scores", () => {
    expect(scanQualityAverage([
      { data: { ...base, scan_quality: { overall_score: 0.8, retry_required: false, angle_coverage: [] } } },
      { data: { ...base, scan_quality: { overall_score: 0.6, retry_required: false, angle_coverage: [] } } },
    ])).toBeCloseTo(0.7);
  });
});
