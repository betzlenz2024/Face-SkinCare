import { describe, expect, it } from "vitest";
import {
  BLURRY_BELOW,
  brightnessVerdict,
  isBlurry,
  laplacianVariance,
  meanBrightness,
  summarizeFrames,
} from "@/lib/frame-quality";

function solid(width: number, height: number, value: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
    data[i + 3] = 255;
  }
  return data;
}

function checkerboard(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const value = (x + y) % 2 === 0 ? 0 : 255;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return data;
}

describe("meanBrightness", () => {
  it("itim → 0", () => {
    expect(meanBrightness(solid(4, 4, 0))).toBe(0);
  });

  it("puti → 255", () => {
    expect(meanBrightness(solid(4, 4, 255))).toBe(255);
  });

  it("gitna → mga 128", () => {
    expect(meanBrightness(solid(4, 4, 128))).toBeCloseTo(128, 0);
  });

  it("walang laman → 0, hindi NaN", () => {
    expect(meanBrightness(new Uint8ClampedArray(0))).toBe(0);
  });
});

describe("laplacianVariance", () => {
  it("pantay na kulay → 0 (walang detalye)", () => {
    expect(laplacianVariance(solid(8, 8, 120), 8, 8)).toBe(0);
  });

  it("checkerboard → mataas (matalas)", () => {
    expect(laplacianVariance(checkerboard(16, 16), 16, 16)).toBeGreaterThan(BLURRY_BELOW * 10);
  });

  it("sobrang liit na larawan → 0, hindi crash", () => {
    expect(laplacianVariance(solid(2, 2, 100), 2, 2)).toBe(0);
  });

  it("mas matalas ang checkerboard kaysa pantay", () => {
    const sharp = laplacianVariance(checkerboard(16, 16), 16, 16);
    const flat = laplacianVariance(solid(16, 16, 120), 16, 16);
    expect(sharp).toBeGreaterThan(flat);
  });
});

describe("brightnessVerdict", () => {
  it("madilim", () => {
    expect(brightnessVerdict(10)).toBe("dark");
    expect(brightnessVerdict(54)).toBe("dark");
  });

  it("maayos", () => {
    expect(brightnessVerdict(55)).toBe("ok");
    expect(brightnessVerdict(128)).toBe("ok");
    expect(brightnessVerdict(205)).toBe("ok");
  });

  it("nasisilaw", () => {
    expect(brightnessVerdict(206)).toBe("bright");
    expect(brightnessVerdict(255)).toBe("bright");
  });
});

describe("isBlurry", () => {
  it("malabo kapag mababa sa threshold", () => {
    expect(isBlurry(BLURRY_BELOW - 1)).toBe(true);
    expect(isBlurry(BLURRY_BELOW)).toBe(false);
  });
});

describe("summarizeFrames", () => {
  const good = { brightness: 120, sharpness: 500 };
  const dark = { brightness: 20, sharpness: 500 };
  const blurry = { brightness: 120, sharpness: 5 };

  it("walang problema → hindi kailangan ng retake", () => {
    const s = summarizeFrames([good, good, good, good, good]);
    expect(s).toMatchObject({ total: 5, dark: 0, blurry: 0, needsRetake: false });
  });

  it("isa lang ang madilim → hindi pa retake", () => {
    expect(summarizeFrames([good, good, dark, good, good]).needsRetake).toBe(false);
  });

  it("tatlong madilim → retake", () => {
    const s = summarizeFrames([good, good, dark, dark, dark]);
    expect(s.dark).toBe(3);
    expect(s.needsRetake).toBe(true);
  });

  it("tatlong malabo → retake", () => {
    const s = summarizeFrames([good, blurry, blurry, blurry, good]);
    expect(s.blurry).toBe(3);
    expect(s.needsRetake).toBe(true);
  });

  it("dalawa lang ang kuha → hindi mag-alok ng retake", () => {
    expect(summarizeFrames([dark, dark]).needsRetake).toBe(false);
  });
});
