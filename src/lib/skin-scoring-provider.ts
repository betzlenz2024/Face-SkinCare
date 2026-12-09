export type SkinScoringProvider = "perfectcorp" | "openai";

export const SKIN_METRIC_TYPES = [
  "acne",
  "age_spot",
  "redness",
  "pore",
  "texture",
  "wrinkle",
  "oiliness",
  "moisture",
  "skin_type",
] as const;

export type SkinMetricType = (typeof SKIN_METRIC_TYPES)[number];

/** Defaults to Perfect Corp so existing deployments keep their current scorer. */
export function getSkinScoringProvider(value = process.env.SKIN_SCORING_PROVIDER): SkinScoringProvider {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return "perfectcorp";
  if (normalized === "perfectcorp" || normalized === "openai") return normalized;
  throw new Error("SKIN_SCORING_PROVIDER must be either 'perfectcorp' or 'openai'.");
}
