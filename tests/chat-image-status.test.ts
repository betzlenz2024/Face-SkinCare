import { describe, expect, it } from "vitest";
import { imageDeliveryWarning } from "@/lib/chat-image-status";

describe("imageDeliveryWarning", () => {
  it("asks users to re-upload an image whose original bytes are missing", () => {
    const warning = imageDeliveryWarning("photo.jpg", "original_missing", "fil");
    expect(warning).toContain("photo.jpg");
    expect(warning).toContain("i-upload muli");
    expect(warning).toContain("mismong larawan");
  });

  it("says when the selected model only receives extracted text", () => {
    const warning = imageDeliveryWarning("photo.jpg", "model_unsupported", "en");
    expect(warning).toContain("does not accept images");
    expect(warning).toContain("actual image was not sent");
  });

  it("says when private storage could not provide the original image", () => {
    const warning = imageDeliveryWarning("photo.jpg", "storage_unavailable", "en");
    expect(warning).toContain("private storage");
    expect(warning).toContain("upload it again");
  });
});
