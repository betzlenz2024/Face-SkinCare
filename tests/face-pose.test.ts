import { describe, expect, it } from "vitest";
import { faceCropRect, poseFromLandmarks } from "@/lib/face-pose";

describe("faceCropRect", () => {
  it("targets about 72% face width and preserves a 480px short side", () => {
    const crop = faceCropRect({ left: 0.2, right: 0.8, top: 0.2, bottom: 0.8 }, 1000, 1000);

    expect(600 / crop.width).toBeCloseTo(0.72, 2);
    expect(Math.min(crop.width, crop.height)).toBeGreaterThanOrEqual(480);
    expect(crop.x).toBeGreaterThanOrEqual(0);
    expect(crop.y).toBeGreaterThanOrEqual(0);
    expect(crop.x + crop.width).toBeLessThanOrEqual(1000);
    expect(crop.y + crop.height).toBeLessThanOrEqual(1000);
  });

  it("clamps the crop to frame edges without extending beyond the source", () => {
    const crop = faceCropRect({ left: 0.05, right: 0.67, top: 0.1, bottom: 0.9 }, 640, 480);

    expect(crop.x).toBe(0);
    expect(crop.y).toBe(0);
    expect(crop.x + crop.width).toBeLessThanOrEqual(640);
    expect(crop.y + crop.height).toBeLessThanOrEqual(480);
    expect(Math.min(crop.width, crop.height)).toBe(480);
  });
});

describe("poseFromLandmarks", () => {
  it("returns cheek/forehead/chin bounds for front-image cropping", () => {
    const landmarks = Array.from({ length: 455 }, () => ({ x: 0.5, y: 0.5 }));
    landmarks[1] = { x: 0.5, y: 0.45 };
    landmarks[10] = { x: 0.5, y: 0.2 };
    landmarks[152] = { x: 0.5, y: 0.8 };
    landmarks[234] = { x: 0.2, y: 0.5 };
    landmarks[454] = { x: 0.8, y: 0.5 };

    expect(poseFromLandmarks(landmarks, 1)?.faceBounds).toEqual({
      left: 0.2,
      right: 0.8,
      top: 0.2,
      bottom: 0.8,
    });
  });
});
