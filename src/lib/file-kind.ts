export type FileKind = "pdf" | "image";

const IMAGE_MIME: Record<string, string> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/gif": "image/gif",
};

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
  return null;
}

/** Ang mime ay galing sa browser; ang totoong bytes ang sinusunod. */
export function imageMime(bytes: Uint8Array, declared: string): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x89) return "image/png";
  if (ascii(bytes, 0, 4) === "GIF8") return "image/gif";
  return IMAGE_MIME[declared] ?? "image/png";
}
