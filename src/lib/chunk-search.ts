import type { Chunk } from "@/lib/chunks";
import { estimateTokens } from "@/lib/tokens";
import { cutAtBreak } from "@/lib/text-cut";

/** Mga salitang walang dalang kahulugan sa paghahanap — Filipino at English. */
const STOPWORDS = new Set([
  "ang", "ng", "mga", "sa", "na", "at", "ay", "ko", "mo", "ka", "si", "ni", "kay",
  "ito", "iyon", "para", "kung", "dahil", "may", "mayroon", "wala", "hindi", "oo",
  "po", "opo", "ba", "din", "rin", "lang", "lamang", "pa", "daw", "raw", "naman",
  "yung", "ano", "sino", "saan", "kailan", "paano", "bakit", "pag", "pang", "the", "a", "an",
  "of", "to", "in", "is", "are", "was", "were", "be", "been", "it", "its", "this",
  "that", "these", "those", "and", "or", "but", "if", "then", "than", "so", "for",
  "on", "at", "by", "with", "from", "as", "about", "into", "over", "after",
  "before", "what", "which", "who", "how", "why", "when", "where", "does", "do",
  "did", "can", "could", "should", "would", "will", "shall", "might", "must",
  "i", "you", "he", "she", "we", "they", "me", "him", "her", "us", "them", "my",
  "your", "his", "our", "their", "please", "give", "tell", "explain",
]);

export function terms(text: string): string[] {
  const found = text.toLowerCase().match(/[a-z0-9ñ]+/g) ?? [];
  return found.filter((term) => term.length >= 3 && !STOPWORDS.has(term));
}

/** BM25: hinihingi ang salita ng tanong, hindi ang haba ng pahina. */
export function rankChunks(chunks: Chunk[], query: string): { idx: number; score: number }[] {
  if (!chunks.length) return [];

  const asked = Array.from(new Set(terms(query)));
  const counts = chunks.map((chunk) => {
    const map = new Map<string, number>();
    for (const term of terms(chunk.content)) map.set(term, (map.get(term) ?? 0) + 1);
    return map;
  });

  const lengths = chunks.map((chunk) => chunk.content.length);
  const average = lengths.reduce((total, length) => total + length, 0) / chunks.length || 1;
  const k1 = 1.5;
  const b = 0.75;

  const idf = new Map<string, number>();
  for (const term of asked) {
    const df = counts.reduce((total, map) => total + (map.has(term) ? 1 : 0), 0);
    idf.set(term, Math.log(1 + (chunks.length - df + 0.5) / (df + 0.5)));
  }

  return chunks
    .map((chunk, index) => {
      let score = 0;
      for (const term of asked) {
        const tf = counts[index].get(term) ?? 0;
        if (!tf) continue;
        const normal = 1 - b + (b * lengths[index]) / average;
        score += (idf.get(term) ?? 0) * ((tf * (k1 + 1)) / (tf + k1 * normal));
      }
      return { idx: chunk.idx, score };
    })
    .sort((left, right) => right.score - left.score || left.idx - right.idx);
}

/**
 * Pinipili ang mga chunk na kasya sa budget, pinaka-kaugnay muna. Kapag walang
 * salitang tumama (hal. "ibuod mo"), unahan ng file ang ibibigay — kapareho ng
 * dating gawi, para hindi mabigyan ng walang kaugnay na pahina ang model.
 */
export function selectChunks(
  chunks: Chunk[],
  query: string,
  allowanceTokens: number,
): { chunks: Chunk[]; tokens: number; trimmed: boolean } {
  const allowance = Math.max(0, Math.floor(allowanceTokens));
  if (!chunks.length || allowance <= 0) {
    return { chunks: [], tokens: 0, trimmed: chunks.length > 0 };
  }

  const ranked = rankChunks(chunks, query);
  const byScore = (ranked[0]?.score ?? 0) > 0;
  const order = byScore ? ranked.map((entry) => entry.idx) : chunks.map((chunk) => chunk.idx);
  const lookup = new Map(chunks.map((chunk) => [chunk.idx, chunk]));

  const picked: Chunk[] = [];
  let used = 0;

  for (const idx of order) {
    const chunk = lookup.get(idx);
    if (!chunk) continue;

    if (used + chunk.tokens > allowance) {
      // Walang kasya sa natitira: putulin ang pinaka-kaugnay, huwag iwanang blangko.
      // Kahit 30 tokens lang ang natitira, may nababasa pa rin — at hindi
      // nagkukunwaring "walang file" ang sagot.
      if (!picked.length && allowance > 0) {
        const content = cutAtBreak(chunk.content, Math.floor(allowance * 3.2));
        if (content) {
          picked.push({ ...chunk, content, tokens: estimateTokens(content) });
          used += estimateTokens(content);
        }
      }
      continue;
    }

    picked.push(chunk);
    used += chunk.tokens;
    if (used >= allowance) break;
  }

  picked.sort((left, right) => left.idx - right.idx);
  return { chunks: picked, tokens: used, trimmed: picked.length < chunks.length };
}
