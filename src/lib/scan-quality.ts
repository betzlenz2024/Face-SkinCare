export const REQUIRED_SCAN_ANGLES = ["front", "left", "right", "upper", "lower"] as const;

export type RequiredScanAngle = (typeof REQUIRED_SCAN_ANGLES)[number];

export interface ImageQualityMetrics {
  width: number;
  height: number;
  brightness: number;
  contrast: number;
  sharpness: number;
}

export interface NormalizedFaceBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const MIN_SCAN_QUALITY = {
  shortestSide: 480,
  brightness: 35,
  contrast: 18,
  sharpness: 6,
} as const;

/** Face needs to occupy enough of the front frame to preserve skin detail. */
export const MIN_FRONT_FACE_WIDTH_RATIO = 0.28;
export const MIN_FACE_REGION_SIDE = 160;

export function hasAllScanAngles(angles: string[]) {
  return REQUIRED_SCAN_ANGLES.every((angle) => angles.includes(angle)) && new Set(angles).size === REQUIRED_SCAN_ANGLES.length;
}

export function qualityFromPixels(pixels: Uint8ClampedArray, width: number, height: number): ImageQualityMetrics {
  let sum = 0;
  let sumSquares = 0;
  let edgeSum = 0;
  let samples = 0;
  let previous = 0;
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 160));

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const i = (y * width + x) * 4;
      const luminance = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
      sum += luminance;
      sumSquares += luminance * luminance;
      if (samples > 0) edgeSum += Math.abs(luminance - previous);
      previous = luminance;
      samples += 1;
    }
  }

  const brightness = samples ? sum / samples : 0;
  const contrast = samples ? Math.sqrt(Math.max(0, sumSquares / samples - brightness * brightness)) : 0;
  const sharpness = samples > 1 ? edgeSum / (samples - 1) : 0;
  return { width, height, brightness, contrast, sharpness };
}

export function hasUsableFaceRegion(metrics: ImageQualityMetrics) {
  return Math.min(metrics.width, metrics.height) >= MIN_FACE_REGION_SIDE;
}

export function faceQualityFailure(metrics: ImageQualityMetrics) {
  if (!hasUsableFaceRegion(metrics)) return "resolution" as const;
  if (metrics.brightness < MIN_SCAN_QUALITY.brightness || metrics.brightness > 225) return "lighting" as const;
  if (metrics.contrast < MIN_SCAN_QUALITY.contrast) return "contrast" as const;
  if (metrics.sharpness < MIN_SCAN_QUALITY.sharpness) return "sharpness" as const;
  return null;
}

export function frontFaceQualityFailure(faceWidthRatio: number, metrics: ImageQualityMetrics) {
  if (faceWidthRatio < MIN_FRONT_FACE_WIDTH_RATIO) return "face_small" as const;
  const failure = faceQualityFailure(metrics);
  if (failure === "resolution") return "face_small" as const;
  if (failure === "lighting") return "face_lighting" as const;
  if (failure === "contrast") return "face_low_contrast" as const;
  if (failure === "sharpness") return "face_blurry" as const;
  return null;
}

export function qualityFailure(metrics: ImageQualityMetrics) {
  const shortestSide = Math.min(metrics.width, metrics.height);
  if (shortestSide < MIN_SCAN_QUALITY.shortestSide) return "resolution" as const;
  if (metrics.brightness < MIN_SCAN_QUALITY.brightness || metrics.brightness > 225) return "lighting" as const;
  if (metrics.contrast < MIN_SCAN_QUALITY.contrast) return "contrast" as const;
  if (metrics.sharpness < MIN_SCAN_QUALITY.sharpness) return "sharpness" as const;
  return null;
}

export function clampConfidence(value: number) {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

export const MIN_REPORT_CONFIDENCE = 0.55;
