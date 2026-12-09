import { describe, expect, it } from "vitest";
import { frontFaceQualityFailure, type ImageQualityMetrics } from "@/lib/scan-quality";

const clearFace: ImageQualityMetrics = {
  width: 280,
  height: 360,
  brightness: 120,
  contrast: 42,
  sharpness: 12,
};

describe("front face quality gate", () => {
  it("accepts a sufficiently large, well-lit, sharp face region", () => {
    expect(frontFaceQualityFailure(0.32, clearFace)).toBeNull();
  });

  it("rejects a face that is too small in the frame", () => {
    expect(frontFaceQualityFailure(0.2, clearFace)).toBe("face_small");
  });

  it("rejects a face region below the minimum pixel size", () => {
    expect(frontFaceQualityFailure(0.32, { ...clearFace, width: 120 })).toBe("face_small");
  });

  it("rejects poor face-region lighting", () => {
    expect(frontFaceQualityFailure(0.32, { ...clearFace, brightness: 20 })).toBe("face_lighting");
  });

  it("rejects low-contrast and blurry face regions", () => {
    expect(frontFaceQualityFailure(0.32, { ...clearFace, contrast: 10 })).toBe("face_low_contrast");
    expect(frontFaceQualityFailure(0.32, { ...clearFace, sharpness: 2 })).toBe("face_blurry");
  });
});
