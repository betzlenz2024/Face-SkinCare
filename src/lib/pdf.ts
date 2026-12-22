import { extractText, getDocumentProxy } from "unpdf";
import { cutAtBreak } from "@/lib/text-cut";

export { MAX_UPLOAD_BYTES as MAX_PDF_BYTES } from "@/lib/file-kind";
export const MAX_PDF_PAGES = 200;
/**
 * Hangganan sa storage, hindi sa pagbasa: hinahati na ang text sa chunks, kaya
 * ang bawat tanong ay ang kaugnay na pahina lang ang ipinapadala.
 */
export const MAX_PDF_CHARS = 2_000_000;
/** Kulang ito, malamang scanned na larawan ang PDF at walang makuhang text. */
export const MIN_PDF_CHARS = 40;

export type PdfFailure = "invalid" | "too_many_pages" | "no_text";

export class PdfError extends Error {
  constructor(readonly reason: PdfFailure) {
    super(reason);
    this.name = "PdfError";
  }
}

export type ExtractedPdf = {
  text: string;
  /** Text ng bawat pahina, para may tandang pahina ang bawat chunk. */
  pageTexts: string[];
  pages: number;
  chars: number;
  truncated: boolean;
};

/** Pinipiga ang putol-putol na whitespace ng PDF extraction. */
function normalize(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractPdf(data: Uint8Array): Promise<ExtractedPdf> {
  let pages = 0;
  let raw: string[] = [];

  try {
    const doc = await getDocumentProxy(data);
    pages = doc.numPages;
    if (pages > MAX_PDF_PAGES) throw new PdfError("too_many_pages");
    raw = (await extractText(doc, { mergePages: false })).text;
  } catch (error) {
    if (error instanceof PdfError) throw error;
    throw new PdfError("invalid");
  }

  const pageTexts = raw.map((page) => normalize(page));
  const text = normalize(pageTexts.join("\n\n"));
  if (text.length < MIN_PDF_CHARS) throw new PdfError("no_text");

  if (text.length > MAX_PDF_CHARS) {
    const kept = cutAtBreak(text, MAX_PDF_CHARS);
    return { text: kept, pageTexts: [kept], pages, chars: kept.length, truncated: true };
  }

  return { text, pageTexts, pages, chars: text.length, truncated: false };
}
