import { adherenceSummary } from "./adherence";
import { appDateString } from "./routine";
import type { Severity, SkinReportData } from "./types";

const severityRank: Record<Severity, number> = {
  none: 0,
  mild: 1,
  moderate: 2,
  noticeable: 3,
};

export const MIN_SCANS = 4;
export const MIN_PER_GROUP = 2;
export const HIGH_ADHERENCE = 0.7;

type ReportLike = { id: string; created_at: string; data: SkinReportData };
type LogLike = { log_date: string; step_key: string };

export interface ScanPoint {
  id: string;
  date: string;
  adherence: number;
  severity: number;
}

export interface Group {
  count: number;
  mean: number;
}

export type ScanAdherenceState =
  | { status: "not-enough-scans"; have: number; needed: number }
  | { status: "no-common-characteristics"; scans: number }
  | { status: "no-variation"; high: number; low: number }
  | { status: "ready"; comparable: string[]; high: Group; low: Group; delta: number };

function normalizeName(name: string) {
  return name.trim().toLocaleLowerCase("fil-PH").replace(/\s+/g, " ");
}

/**
 * Ang mga katangiang lumitaw sa LAHAT ng scan. Kung magkaiba ang set kada scan,
 * hindi maihahambing ang average — kaya ito lang ang isinasama.
 */
export function comparableCharacteristics(reports: ReportLike[]): string[] {
  const sets = reports
    .map((report) => (report.data?.characteristics ?? []).map((item) => normalizeName(item.name)))
    .filter((names) => names.length > 0);

  if (sets.length === 0) return [];

  const [first, ...rest] = sets;
  const common = first.filter((name) => rest.every((set) => set.includes(name)));
  return [...new Set(common)].sort();
}

export function buildScanPoints(
  reports: ReportLike[],
  logs: LogLike[],
  expectedSteps: number,
): ScanPoint[] {
  const comparable = comparableCharacteristics(reports);
  if (comparable.length === 0 || expectedSteps <= 0) return [];

  const firstLog = logs.reduce<string | undefined>(
    (min, log) => (!min || log.log_date < min ? log.log_date : min),
    undefined,
  );

  const points: ScanPoint[] = [];

  for (const report of reports) {
    const date = appDateString(new Date(report.created_at));
    // Walang check-in bago ang scan — walang pagsusukat na maihahambing.
    if (!firstLog || firstLog > date) continue;

    const byName = new Map(
      (report.data?.characteristics ?? []).map((item) => [normalizeName(item.name), item]),
    );

    const ranks: number[] = [];
    for (const name of comparable) {
      const match = byName.get(name);
      if (!match) break;
      ranks.push(severityRank[match.severity]);
    }
    if (ranks.length !== comparable.length) continue;

    const { weekRatio } = adherenceSummary(logs, date, expectedSteps);
    points.push({
      id: report.id,
      date,
      adherence: weekRatio,
      severity: ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length,
    });
  }

  return points.sort((a, b) => a.date.localeCompare(b.date));
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Inihahambing ang tindi ng pagtataya sa pagitan ng mataas at mababang
 * pagsunod. Kaugnayan lang ito — hindi sanhi. Kailangan ng sapat na scan sa
 * magkabilang grupo bago magpakita ng numero, kung hindi ay ingay lang.
 */
export function scanAdherenceState(
  reports: ReportLike[],
  logs: LogLike[],
  expectedSteps: number,
): ScanAdherenceState {
  const withCharacteristics = reports.filter(
    (report) => (report.data?.characteristics ?? []).length > 0,
  );

  if (withCharacteristics.length < MIN_SCANS) {
    return { status: "not-enough-scans", have: withCharacteristics.length, needed: MIN_SCANS };
  }

  const comparable = comparableCharacteristics(withCharacteristics);
  if (comparable.length === 0) {
    return { status: "no-common-characteristics", scans: withCharacteristics.length };
  }

  const points = buildScanPoints(withCharacteristics, logs, expectedSteps);
  if (points.length < MIN_SCANS) {
    return { status: "not-enough-scans", have: points.length, needed: MIN_SCANS };
  }

  const highPoints = points.filter((point) => point.adherence >= HIGH_ADHERENCE);
  const lowPoints = points.filter((point) => point.adherence < HIGH_ADHERENCE);

  if (highPoints.length < MIN_PER_GROUP || lowPoints.length < MIN_PER_GROUP) {
    return { status: "no-variation", high: highPoints.length, low: lowPoints.length };
  }

  const high: Group = { count: highPoints.length, mean: mean(highPoints.map((p) => p.severity)) };
  const low: Group = { count: lowPoints.length, mean: mean(lowPoints.map((p) => p.severity)) };

  return {
    status: "ready",
    comparable,
    high,
    low,
    delta: low.mean - high.mean,
  };
}
