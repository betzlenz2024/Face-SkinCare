/** Ilang porsyento ng credits ang itinuturing na "malapit nang maubos". */
export const LOW_CREDITS_RATIO = 0.05;
/** Sa ilalim nito, lumalabas ang counter ng characters — babala, hindi instruction. */
export const CHAR_COUNTER_RATIO = 0.9;

export function shouldShowSend(input: string): boolean {
  return input.trim().length > 0;
}

export type CreditsLevel = "ok" | "low" | "empty";

export function creditsLevel(available: number, total: number | null): CreditsLevel {
  if (available <= 0) return "empty";
  if (total && total > 0) return available <= total * LOW_CREDITS_RATIO ? "low" : "ok";
  return available <= 5 ? "low" : "ok";
}

export function shouldShowCharCounter(length: number, maxChars: number | null): boolean {
  if (!maxChars || maxChars <= 0) return false;
  return length >= maxChars * CHAR_COUNTER_RATIO;
}
