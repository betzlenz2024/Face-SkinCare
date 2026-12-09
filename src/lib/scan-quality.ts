export const REQUIRED_SCAN_ANGLES = ["front", "left", "right", "upper", "lower"] as const;

export type RequiredScanAngle = (typeof REQUIRED_SCAN_ANGLES)[number];

export interface ImageQualityMetrics {
  width: number;
  height: number;
  brightness: number;
  contrast: number;
  sharpness: number;
}

export const MIN_SCAN_QUALITY = {
  shortestSide: 480,
  brightness: 35,
  contrast: 18,
  sharpness: 6,
} as const;

export function hasAllScanAngles(angles: string[]) {
  return REQUIRED_SCAN_ANGLES.every((angle) => angles.includes(angle)) && new Set(angles).size === REQUIRED_SCAN_ANGLES.length;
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
