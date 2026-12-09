export interface DecodedScanImage {
  bytes: Buffer;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  extension: "jpg" | "png" | "webp";
}

export function decodeScanImageDataUrl(dataUrl: string): DecodedScanImage | null {
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(dataUrl);
  if (!match) return null;

  const format = match[1].toLowerCase();
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0) return null;

  if (format === "jpeg") return { bytes, contentType: "image/jpeg", extension: "jpg" };
  if (format === "png") return { bytes, contentType: "image/png", extension: "png" };
  return { bytes, contentType: "image/webp", extension: "webp" };
}
