export type FileKind = "pdf" | "image" | "heic";

/**
 * Ang Vercel ay 4.5 MB lang ang tinatanggap na request body. Kapag mas malaki,
 * hindi na umaabot sa atin ang request at generic ang error — kaya mas mabuting
 * tayo ang magsabi.
 */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const IMAGE_MIME: Record<string, string> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/gif": "image/gif",
};

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heif", "mif1", "msf1"]);

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.slice(start, end));
}

/** Hindi mapagkakatiwalaan ang `file.type`; ang unang bytes ang totoo. */
export function sniffFile(bytes: Uint8Array): FileKind | null {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "pdf"; // %PDF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image"; // JPEG
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG") return "image";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image";
  if (ascii(bytes, 0, 4) === "GIF8") return "image";
  // Litrato ng iPhone: `ftyp` sa byte 4, brand sa byte 8.
  if (ascii(bytes, 4, 8) === "ftyp" && HEIC_BRANDS.has(ascii(bytes, 8, 12))) return "heic";
  return null;
}

/** Ang mime ay galing sa browser; ang totoong bytes ang sinusunod. */
export function imageMime(bytes: Uint8Array, declared: string): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x89) return "image/png";
  if (ascii(bytes, 0, 4) === "GIF8") return "image/gif";
  return IMAGE_MIME[declared] ?? "image/png";
}
