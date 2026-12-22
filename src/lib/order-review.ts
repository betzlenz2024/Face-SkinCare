import { localized, type Language } from "@/lib/language";

/**
 * Ang `review_gcash_order` ay tumatanggap lang ng `pending_review`. Ang lumang
 * order na walang resibo (`created`) ay lumalabas pa rin sa admin list, kaya
 * kailangang malaman ng UI kung alin ang totoong maaaring i-approve.
 */
export function isReviewable(status: string): boolean {
  return status === "pending_review";
}

export function orderStatusLabel(status: string, language: Language): string {
  switch (status) {
    case "created":
      return localized(language, "No proof yet", "Wala pang proof");
    case "pending_review":
      return localized(language, "Ready to review", "Handa nang i-review");
    case "activated":
      return localized(language, "Activated", "Na-activate");
    case "declined":
      return localized(language, "Declined", "Tinanggihan");
    case "expired":
      return localized(language, "Expired", "Nag-expire");
    case "cancelled":
      return localized(language, "Cancelled", "Kinansela");
    default:
      return status;
  }
}

/**
 * Ang RPC ay nagsasabi ng `not_reviewable` at ng totoong status. Dati, ang
 * hilaw na salitang iyon ang lumalabas sa screen ng admin.
 */
export function reviewErrorMessage(
  reason: string | null | undefined,
  status: string | null | undefined,
  language: Language,
): string {
  switch (reason) {
    case "not_reviewable":
      return status === "created"
        ? localized(
            language,
            "This order has no receipt yet. Approve is only possible after the student submits proof.",
            "Wala pang resibo ang order na ito. Maaari lang i-approve kapag nagpasa na ng proof ang estudyante.",
          )
        : localized(
            language,
            `This order can no longer be reviewed (status: ${status ?? "unknown"}).`,
            `Hindi na maaaring i-review ang order na ito (status: ${status ?? "hindi alam"}).`,
          );
    case "not_found":
      return localized(language, "Order not found.", "Hindi mahanap ang order.");
    case "duplicate_receipt":
      return localized(language, "This receipt was already used.", "Nagamit na ang resibong ito.");
    case "order_closed":
      return localized(language, "This order is already closed.", "Sarado na ang order na ito.");
    case "invalid_reference":
      return localized(
        language,
        "Enter the GCash reference number (at least 4 characters).",
        "Ilagay ang GCash reference number (4 na character o higit pa).",
      );
    case "unauthenticated":
      return localized(language, "Sign in again.", "Mag-sign in muli.");
    default:
      return reason ?? localized(language, "Review failed.", "Nabigo ang review.");
  }
}
