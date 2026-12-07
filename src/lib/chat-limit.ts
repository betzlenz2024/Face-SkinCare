import { appDateString } from "./routine";

export const CHAT_DAILY_LIMIT = 10;

/** Simula ng araw sa Asia/Manila, bilang timestamp na kayang basahin ng Postgres. */
export function startOfManilaDay(now = new Date()): string {
  return `${appDateString(now)}T00:00:00+08:00`;
}
