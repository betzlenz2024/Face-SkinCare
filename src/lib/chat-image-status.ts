export type ImageDeliveryIssue = "original_missing" | "model_unsupported" | "storage_unavailable";

export function imageDeliveryWarning(
  filename: string,
  issue: ImageDeliveryIssue,
  language: "en" | "fil",
): string {
  if (issue === "original_missing") {
    return language === "en"
      ? `The original image for ${filename} is not stored (it may have been uploaded before direct image support). Remove it and upload it again to send the actual image.`
      : `Walang nakaimbak na orihinal na larawan para sa ${filename} (maaaring na-upload ito bago sinuportahan ang direktang pagpapadala ng image). Alisin ito at i-upload muli para maipadala ang mismong larawan.`;
  }
  if (issue === "model_unsupported") {
    return language === "en"
      ? `The selected chat model does not accept images, so ${filename} was sent as extracted text only. The actual image was not sent.`
      : `Hindi tumatanggap ng larawan ang napiling chat model, kaya text na nakuha lang ang ipinadala para sa ${filename}. Hindi naipadala ang mismong larawan.`;
  }
  return language === "en"
    ? `The original image ${filename} could not be loaded from private storage, so it was not sent to the model. Remove and upload it again.`
    : `Hindi makuha sa private storage ang orihinal na larawan na ${filename}, kaya hindi ito naipadala sa model. Alisin ito at i-upload muli.`;
}
