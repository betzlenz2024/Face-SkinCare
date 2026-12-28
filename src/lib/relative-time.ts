import { localized, type Language } from "@/lib/language";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/**
 * Maikling oras para sa listahan: "5m", "2h", "3d", tapos petsa. Ang buong
 * oras ay nasa tooltip, kaya hindi kailangang maging detalyado ito.
 */
export function relativeTime(iso: string | null | undefined, language: Language, now = Date.now()): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";

  const elapsed = Math.max(0, now - time);
  if (elapsed < MINUTE) return localized(language, "now", "ngayon");
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h`;
  if (elapsed < WEEK) return `${Math.floor(elapsed / DAY)}d`;

  return new Date(time).toLocaleDateString(language === "fil" ? "fil-PH" : "en-PH", {
    month: "short",
    day: "numeric",
  });
}

/** Ang buong oras para sa tooltip, hal. "Mar 3, 2026, 2:15 PM". */
export function exactTime(iso: string | null | undefined, language: Language): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  return new Date(time).toLocaleString(language === "fil" ? "fil-PH" : "en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
