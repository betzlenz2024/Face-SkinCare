import { addDays } from "./routine";

export interface AdherenceDay {
  date: string;
  completed: number;
  ratio: number;
}

export interface AdherenceSummary {
  days: AdherenceDay[];
  weekRatio: number;
  previousWeekRatio: number;
  hasPreviousWeek: boolean;
  activeDays: number;
}

type LogLike = { log_date: string; step_key: string };

function countByDay(logs: LogLike[]) {
  const perDay = new Map<string, Set<string>>();
  for (const log of logs) {
    const existing = perDay.get(log.log_date);
    if (existing) existing.add(log.step_key);
    else perDay.set(log.log_date, new Set([log.step_key]));
  }
  return perDay;
}

/** Mas huli sa dalawang petsa — para hindi masama ang mga araw bago magsimula. */
function laterOf(a: string, b: string | undefined) {
  return b && b > a ? b : a;
}

function ratioBetween(
  perDay: Map<string, Set<string>>,
  from: string,
  to: string,
  expectedSteps: number,
) {
  if (expectedSteps <= 0 || from > to) return 0;

  let completed = 0;
  let spanDays = 0;

  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) {
    completed += Math.min(perDay.get(cursor)?.size ?? 0, expectedSteps);
    spanDays += 1;
  }

  return spanDays ? completed / (expectedSteps * spanDays) : 0;
}

/**
 * Ang bawat araw ay may ratio na 0..1 (natapos / inaasahan). Ang lingguhang
 * ratio ay kinukuha mula sa unang check-in, hindi mula sa simula ng window —
 * kung hindi, ang bagong user na 2 araw pa lang ay magmumukhang 29%.
 */
export function adherenceSummary(
  logs: LogLike[],
  today: string,
  expectedSteps: number,
  windowDays = 28,
): AdherenceSummary {
  const perDay = countByDay(logs);
  const firstLog = [...perDay.keys()].sort()[0];

  const days: AdherenceDay[] = [];
  for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const completed = Math.min(perDay.get(date)?.size ?? 0, expectedSteps);
    days.push({
      date,
      completed,
      ratio: expectedSteps > 0 ? completed / expectedSteps : 0,
    });
  }

  const weekStart = addDays(today, -6);
  const previousStart = addDays(today, -13);
  const previousEnd = addDays(today, -7);

  const activeDays = days.slice(-7).filter((day) => day.completed > 0).length;

  return {
    days,
    weekRatio: ratioBetween(perDay, laterOf(weekStart, firstLog), today, expectedSteps),
    previousWeekRatio: ratioBetween(perDay, laterOf(previousStart, firstLog), previousEnd, expectedSteps),
    hasPreviousWeek: Boolean(firstLog) && firstLog! <= previousEnd,
    activeDays,
  };
}
