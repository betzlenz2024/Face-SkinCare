import { appDateString } from "./dates";

/** Web searches kada araw. Kapareho ng search_limit sa 0022. */
export const CHAT_SEARCH_DAILY_LIMIT = 5;

/** Gaano katagal itinatago ang chat history bago tuluyang burahin. */
export const CHAT_HISTORY_DAYS = 30;

export function chatHistoryCutoff(now = new Date()): string {
  return new Date(now.getTime() - CHAT_HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** Simula ng araw sa Asia/Manila, bilang timestamp na kayang basahin ng Postgres. */
export function startOfManilaDay(now = new Date()): string {
  return `${appDateString(now)}T00:00:00+08:00`;
}
