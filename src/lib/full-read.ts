import { estimateTokens } from "@/lib/tokens";

/**
 * Anim kada request: anim na model call na ~2,800 chars ang input, kaya
 * kalmado pa sa loob ng 60s na limitasyon ng function.
 */
export const READ_BATCH_CHUNKS = 6;
/** Maikli lang ang note: buod ng pahina, hindi salin. */
export const NOTE_MAX_TOKENS = 400;
/** Katamtamang haba ng note, para sa tantya ng gastos. */
export const NOTE_EXPECTED_TOKENS = 150;

export const NOTE_PROMPT = `You are indexing one excerpt of a student's file so that later questions can be answered from your notes alone.
Extract whatever a student might ask about: definitions, numbers, names, dates, formulas, steps, claims and conclusions.
Keep the language of the excerpt. Use short bullet points, at most 150 words. Do not add opinions or outside facts.
If the excerpt is only a title page, a table of contents or a reference list, say what it contains in one line.`;

/**
 * Isang credit kada batch. Ang totoong bayad ay ang nasukat na tokens; ito ang
 * tantya na ipinapakita bago magsimula, para walang sorpresa.
 */
export function estimateReadCredits(chunks: number): number {
  if (chunks <= 0) return 0;
  return Math.ceil(chunks / READ_BATCH_CHUNKS);
}

/** Puwede nang sagutin ang buong file kapag may note ang lahat ng chunk. */
export function notesComplete(chunks: { note?: string | null }[]): boolean {
  return chunks.length > 0 && chunks.every((chunk) => Boolean(chunk.note?.trim()));
}

/**
 * Ang mga note, may tandang pahina, para may masabi ang model kung saan galing
 * ang sinasabi niya.
 */
export function notesText(chunks: { note?: string | null; pageFrom: number; pageTo: number }[]): string {
  return chunks
    .filter((chunk) => chunk.note?.trim())
    .map((chunk) =>
      chunk.pageFrom === chunk.pageTo
        ? `[pahina ${chunk.pageFrom}]\n${chunk.note!.trim()}`
        : `[pahina ${chunk.pageFrom}-${chunk.pageTo}]\n${chunk.note!.trim()}`,
    )
    .join("\n\n");
}

export function notesTokens(chunks: { note?: string | null; pageFrom: number; pageTo: number }[]): number {
  return estimateTokens(notesText(chunks));
}
