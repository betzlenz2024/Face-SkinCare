import type { RoutineItem, RoutineStep } from "@/lib/types";

export type RoutinePeriod = "morning" | "evening";

/**
 * Isang hugis lang ang ginagamit ng UI at ng digest. May naka-save nang ulat na
 * string[] bago tayo lumipat sa structured steps — kailangang buksan pa rin.
 */
export function normalizeRoutine(items: RoutineItem[] | null | undefined): RoutineStep[] {
  if (!Array.isArray(items)) return [];

  return items.flatMap((item): RoutineStep[] => {
    if (typeof item === "string") {
      const text = item.trim();
      return text ? [{ step: "", product: text, ingredient: null, frequency: null }] : [];
    }
    if (!item || typeof item !== "object") return [];

    const step = typeof item.step === "string" ? item.step.trim() : "";
    const product = typeof item.product === "string" ? item.product.trim() : "";
    if (!step && !product) return [];

    return [
      {
        step,
        product: product || step,
        ingredient: typeof item.ingredient === "string" && item.ingredient.trim() ? item.ingredient.trim() : null,
        frequency: typeof item.frequency === "string" && item.frequency.trim() ? item.frequency.trim() : null,
      },
    ];
  });
}

/** Isang linya para sa listahan at sa prompt. */
export function routineStepLabel(step: RoutineStep): string {
  const label = step.step && step.step !== step.product ? `${step.step} — ${step.product}` : step.product;
  return step.frequency ? `${label} (${step.frequency})` : label;
}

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
