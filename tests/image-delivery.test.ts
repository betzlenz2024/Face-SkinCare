import { describe, expect, it } from "vitest";
import { imageDeliveryMode } from "@/lib/image-delivery";

describe("imageDeliveryMode", () => {
  it("marks a stored original as direct only when model support is confirmed", () => {
    expect(imageDeliveryMode({ originalStored: true, modelSupportsImages: true })).toBe("direct");
  });

  it("distinguishes OCR-only delivery for text-only models", () => {
    expect(imageDeliveryMode({ originalStored: true, modelSupportsImages: false })).toBe("ocr_only");
  });

  it("asks users to re-upload when the original image is missing", () => {
    expect(imageDeliveryMode({ originalStored: false, modelSupportsImages: true })).toBe("reupload");
  });

  it("fails closed when attachment or provider capability is unknown", () => {
    expect(imageDeliveryMode(null)).toBe("unknown");
    expect(imageDeliveryMode(undefined)).toBe("unknown");
    expect(imageDeliveryMode({ originalStored: true, modelSupportsImages: null })).toBe("unknown");
  });
});
