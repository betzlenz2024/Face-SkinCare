import { estimateTokens } from "@/lib/tokens";
import { cutAtBreak } from "@/lib/text-cut";

/** ~700 tokens kada chunk: kasya ang 8–10 chunk sa 24k na input budget. */
export const CHUNK_CHARS = 2_800;
/** 200 pahina × ~2,000 chars ≈ 140 chunk; sobra pa ang 400. */
export const MAX_CHUNKS = 400;

export type Chunk = {
  idx: number;
  pageFrom: number;
  pageTo: number;
  content: string;
  tokens: number;
  /** Buod ng chunk pagkatapos ng "basahin ang buong file" (0049). */
  note?: string | null;
};

/**
 * Hinahati ang PDF sa maliliit na piraso na may tandang pahina, para sa bawat
 * tanong ay ang kaugnay na pahina lang ang ipapadala — hindi ang unang 24k
 * tokens ng file.
 */
export function chunkPages(pageTexts: string[], maxChars = CHUNK_CHARS): Chunk[] {
  const parts: string[] = [];
  const starts: { offset: number; page: number }[] = [];
  let offset = 0;

  pageTexts.forEach((raw, index) => {
    const page = raw.trim();
    if (!page) return;
    if (parts.length) offset += 2;
    starts.push({ offset, page: index + 1 });
    parts.push(page);
    offset += page.length;
  });

  const text = parts.join("\n\n");
  if (!text || !starts.length) return [];

  const pageAt = (position: number) => {
    let page = starts[0].page;
    for (const start of starts) {
      if (start.offset > position) break;
      page = start.page;
    }
    return page;
  };

  const chunks: Chunk[] = [];
  let cursor = 0;

  while (cursor < text.length && chunks.length < MAX_CHUNKS) {
    const end = Math.min(text.length, cursor + maxChars);
    const cut = end >= text.length ? text.length : cursor + cutAtBreak(text.slice(cursor, end), maxChars).length;
    const content = text.slice(cursor, cut).trim();

    if (content) {
      chunks.push({
        idx: chunks.length,
        pageFrom: pageAt(cursor),
        pageTo: pageAt(Math.max(cursor, cut - 1)),
        content,
        tokens: estimateTokens(content),
      });
    }

    cursor = cut > cursor ? cut : end;
  }

  return chunks;
}
