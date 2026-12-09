import { describe, expect, it } from "vitest";
import { decodeScanImageDataUrl } from "@/lib/scan-image";

describe("decodeScanImageDataUrl", () => {
  it.each([
    ["jpeg", "image/jpeg", "jpg"],
    ["png", "image/png", "png"],
    ["webp", "image/webp", "webp"],
  ] as const)("decodes %s into bytes and storage metadata", (format, contentType, extension) => {
    const image = decodeScanImageDataUrl(`data:image/${format};base64,aGVsbG8=`);
    expect(image).toEqual({ bytes: Buffer.from("hello"), contentType, extension });
  });

  it.each([
    "",
    "data:image/gif;base64,aGVsbG8=",
    "data:image/png;base64,",
    "data:image/jpeg;base64,not base64",
    "https://example.com/photo.jpg",
  ])("rejects invalid or unsupported image data URL: %s", (value) => {
    expect(decodeScanImageDataUrl(value)).toBeNull();
  });
});
