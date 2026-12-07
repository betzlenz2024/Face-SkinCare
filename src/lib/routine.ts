export type RoutinePeriod = "morning" | "evening";

export interface RoutineLogRow {
  log_date: string;
  step_key: string;
}

export function routineStepKey(period: RoutinePeriod, index: number) {
  return `${period}-${index}`;
}

/**
 * YYYY-MM-DD sa Asia/Manila. Ginagamit ito ng server at client pareho para
 * iisa lang ang "ngayon" — kung UTC ng server ang gagamitin, mali ang araw
 * para sa mga user sa Pilipinas tuwing 00:00–08:00 nang lokal.
 */
export function appDateString(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function addDays(isoDate: string, days: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Bilang ng magkakasunod na araw na may kahit isang natapos na hakbang.
 * Nagsisimula sa ngayon, o sa kahapon kung wala pang check-in ngayon — kaya
 * hindi nasisira ang streak ng araw na hindi pa tapos.
 */
export function computeStreak(activeDays: Iterable<string>, today: string) {
  const days = new Set(activeDays);
  let cursor = days.has(today) ? today : addDays(today, -1);
  let streak = 0;

  while (days.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

export function countActiveDays(dates: Iterable<string>, today: string, windowDays: number) {
  const days = new Set(dates);
  let count = 0;

  for (let offset = 0; offset < windowDays; offset += 1) {
    if (days.has(addDays(today, -offset))) count += 1;
  }

  return count;
}
