import { canonicalCharacteristic } from "@/lib/skin-terms";
import type { Severity, SkinCharacteristic, SkinReportData } from "@/lib/types";

const severityRank: Record<Severity, number> = {
  none: 0,
  mild: 1,
  moderate: 2,
  noticeable: 3,
};

export type ProgressDirection = "improving" | "stable" | "worsening" | "uncertain";

export interface ComparisonItem {
  key: string;
  current?: SkinCharacteristic;
  previous?: SkinCharacteristic;
  direction: ProgressDirection;
  delta: number;
}

export interface ProgressSnapshot {
  direction: ProgressDirection;
  improved: number;
  stable: number;
  worsened: number;
  uncertain: number;
  compared: number;
  items: ComparisonItem[];
}

function confidence(item: SkinCharacteristic | undefined) {
  return Math.max(0, Math.min(1, item?.confidence ?? 0));
}

function score(item: SkinCharacteristic | undefined) {
  if (!item || item.severity === "none") return 0;
  return severityRank[item.severity] * confidence(item);
}

function index(items: SkinCharacteristic[]) {
  return new Map(items.map((item) => [canonicalCharacteristic(item.name), item]));
}

export function compareScans(current: SkinReportData, previous: SkinReportData): ProgressSnapshot {
  const currentIndex = index(current.characteristics ?? []);
  const previousIndex = index(previous.characteristics ?? []);
  const keys = new Set([...currentIndex.keys(), ...previousIndex.keys()]);
  const items: ComparisonItem[] = [];

  for (const key of keys) {
    const currentItem = currentIndex.get(key);
    const previousItem = previousIndex.get(key);
    const hasBoth = Boolean(currentItem && previousItem);
    const enoughConfidence = confidence(currentItem) >= 0.55 && confidence(previousItem) >= 0.55;
    const delta = score(previousItem) - score(currentItem);
    let direction: ProgressDirection = "uncertain";

    if (hasBoth && enoughConfidence) {
      if (delta > 0.35) direction = "improving";
      else if (delta < -0.35) direction = "worsening";
      else direction = "stable";
    }

    items.push({ key, current: currentItem, previous: previousItem, direction, delta });
  }

  const compared = items.filter((item) => item.direction !== "uncertain");
  const improved = compared.filter((item) => item.direction === "improving").length;
  const worsened = compared.filter((item) => item.direction === "worsening").length;
  const stable = compared.filter((item) => item.direction === "stable").length;
  const uncertain = items.length - compared.length;

  let direction: ProgressDirection = "uncertain";
  if (compared.length > 0) {
    if (improved > worsened) direction = "improving";
    else if (worsened > improved) direction = "worsening";
    else direction = "stable";
  }

  return { direction, improved, stable, worsened, uncertain, compared: compared.length, items };
}

export function scanQualityAverage(reports: Array<{ data: SkinReportData }>) {
  const scores = reports
    .map((report) => report.data.scan_quality?.overall_score)
    .filter((score): score is number => typeof score === "number" && Number.isFinite(score));
  return scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null;
}
