/**
 * Pagsukat ng kalidad ng kuha — lahat sa browser, walang frame na umaalis.
 *
 * Heuristic ang mga threshold: tinatantiya nila kung masyadong madilim,
 * masyadong maliwanag, o malabo ang kuha. Hindi sila diagnosis — senyales
 * lang para malaman ng user na sayang ang scan.
 */

/** Sa ilalim nito, madilim ang kuha (0–255 na mean luma). */
export const DARK_BELOW = 55;
/** Sa itaas nito, nasisilaw ang kuha. */
export const BRIGHT_ABOVE = 205;
/** Sa ilalim nito, malabo — mababa ang variance ng Laplacian. */
export const BLURRY_BELOW = 40;
/** Ilang masamang kuha bago mag-alok na ulitin. */
export const RETAKE_MIN_BAD = 3;

export type BrightnessVerdict = "dark" | "ok" | "bright";

export interface FrameSample {
  brightness: number;
  sharpness: number;
}

export interface QualitySummary {
  total: number;
  dark: number;
  bright: number;
  blurry: number;
  needsRetake: boolean;
}

/** Mean luma (0–255). Independent ito sa resolution, kaya 64×64 lang ang kailangan. */
export function meanBrightness(data: Uint8ClampedArray): number {
  const pixels = Math.floor(data.length / 4);
  if (!pixels) return 0;
  let sum = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / pixels;
}

/**
 * Variance ng 4-neighbor Laplacian sa luma. Malabo = mababa; matalas = mataas.
 * Dapat sukatan sa buong-res na kuha — nawawala ang detalye kapag dinownscale.
 */
export function laplacianVariance(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): number {
  if (width < 3 || height < 3) return 0;

  const luma = new Float32Array(width * height);
  for (let i = 0, p = 0; p < luma.length; i += 4, p++) {
    luma[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const value = 4 * luma[i] - luma[i - 1] - luma[i + 1] - luma[i - width] - luma[i + width];
      sum += value;
      sumSquares += value * value;
      count++;
    }
  }
  if (!count) return 0;

  const mean = sum / count;
  return sumSquares / count - mean * mean;
}

export function brightnessVerdict(brightness: number): BrightnessVerdict {
  if (brightness < DARK_BELOW) return "dark";
  if (brightness > BRIGHT_ABOVE) return "bright";
  return "ok";
}

export function isBlurry(sharpness: number): boolean {
  return sharpness < BLURRY_BELOW;
}

/**
 * Kailangan ng retake kapag sapat ang bilang ng masasamang kuha — hindi kapag
 * isa lang. Ayaw nating pilitin ang user na ulitin ang maayos na scan.
 */
export function summarizeFrames(frames: FrameSample[]): QualitySummary {
  const dark = frames.filter((f) => brightnessVerdict(f.brightness) === "dark").length;
  const bright = frames.filter((f) => brightnessVerdict(f.brightness) === "bright").length;
  const blurry = frames.filter((f) => isBlurry(f.sharpness)).length;

  return {
    total: frames.length,
    dark,
    bright,
    blurry,
    needsRetake:
      frames.length >= RETAKE_MIN_BAD && (dark >= RETAKE_MIN_BAD || blurry >= RETAKE_MIN_BAD),
  };
}
