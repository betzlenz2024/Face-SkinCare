import { appDateString } from "./routine";

/** Libreng tanong kada araw, para sa lahat — may binili man o wala. */
export const CHAT_FREE_DAILY_LIMIT = 10;

/** Web searches kada araw. Kapareho ng search_limit sa 0021. */
export const CHAT_SEARCH_DAILY_LIMIT = 3;

/** Hanggang kailan binibilang ang biniling credits para sa bonus. */
export const CHAT_PURCHASE_WINDOW_DAYS = 30;

/** Pinakamalaking bonus — isang p200 (50 credits) ang kaya. */
export const CHAT_PURCHASE_BONUS_CAP = 50;

/** Pinakamalaking limit na posible: 10 + 50. */
export const CHAT_MAX_DAILY_LIMIT = CHAT_FREE_DAILY_LIMIT + CHAT_PURCHASE_BONUS_CAP;

/** Gaano katagal itinatago ang chat history bago tuluyang burahin. */
export const CHAT_HISTORY_DAYS = 30;

/** 1 credit na binili = 1 dagdag na tanong kada araw, hanggang 50. */
export function dailyChatLimit(purchasedCredits: number): number {
  // NaN lang ang dapat maging 0; ang Infinity ay dapat ma-cap, hindi maging base.
  const credits = Number.isNaN(purchasedCredits) ? 0 : Math.trunc(purchasedCredits);
  const bonus = Math.min(Math.max(0, credits), CHAT_PURCHASE_BONUS_CAP);
  return CHAT_FREE_DAILY_LIMIT + bonus;
}

export function chatPurchaseCutoff(now = new Date()): string {
  return new Date(now.getTime() - CHAT_PURCHASE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function chatHistoryCutoff(now = new Date()): string {
  return new Date(now.getTime() - CHAT_HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** Simula ng araw sa Asia/Manila, bilang timestamp na kayang basahin ng Postgres. */
export function startOfManilaDay(now = new Date()): string {
  return `${appDateString(now)}T00:00:00+08:00`;
}
