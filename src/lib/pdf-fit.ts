import { estimateTokens } from "@/lib/tokens";
import { cutAtBreak } from "@/lib/text-cut";

export type DocumentForModel = { filename: string; pages: number; content: string };

/**
 * Hinahati ang budget sa pagitan ng PDF at ng tanong. Kapag malaki ang PDF,
 * pinuputol ito — mas mabuting bahagi lang ang mabasa kaysa tanggihan nang
 * tuluyan. Ang `truncated` ang nagsasabi sa user na hindi buo ang nabasa.
 *
 * Hiwalay ito sa `pdf.ts` para hindi mabunot ng chat route ang pdfjs.
 */
export function fitDocuments<T extends DocumentForModel>(
  documents: T[],
  allowanceTokens: number,
): { documents: T[]; tokens: number; truncated: boolean } {
  let left = Math.max(0, Math.floor(allowanceTokens));
  let truncated = false;
  const fitted: T[] = [];

  for (const document of documents) {
    if (left <= 0) {
      truncated = true;
      break;
    }

    const cost = estimateTokens(document.content);
    if (cost <= left) {
      fitted.push(document);
      left -= cost;
      continue;
    }

    const content = cutAtBreak(document.content, Math.floor(left * 3.2));
    if (content.length > 0) {
      fitted.push({ ...document, content });
      left = 0;
    }
    truncated = true;
  }

  const tokens = fitted.reduce((total, document) => total + estimateTokens(document.content), 0);
  return { documents: fitted, tokens, truncated };
}
