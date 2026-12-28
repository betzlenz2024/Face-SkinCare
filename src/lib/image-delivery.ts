export type ImageDeliveryStatus = {
  originalStored: boolean;
  modelSupportsImages: boolean | null;
};

export type ImageDeliveryMode = "direct" | "ocr_only" | "reupload" | "unknown";

/** Never imply the raw image will be sent unless storage and model support are both confirmed. */
export function imageDeliveryMode(status: ImageDeliveryStatus | null | undefined): ImageDeliveryMode {
  if (!status) return "unknown";
  if (!status.originalStored) return "reupload";
  if (status.modelSupportsImages === true) return "direct";
  if (status.modelSupportsImages === false) return "ocr_only";
  return "unknown";
}
