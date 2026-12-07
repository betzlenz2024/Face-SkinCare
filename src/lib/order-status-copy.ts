import type { PushPayload } from "@/lib/push";

export type ReviewedOrder = {
  id: number;
  user_id: string;
  status: "approved" | "declined";
  credits: number;
  decline_reason: string | null;
};

export function orderStatusCopy(
  order: ReviewedOrder,
  language: "en" | "fil",
): PushPayload {
  if (order.status === "approved") {
    return language === "fil"
      ? {
          title: "Naaprubahan ang order",
          body: `Naidagdag ang ${order.credits} credits sa balanse mo. Salamat!`,
          url: "/dashboard",
          tag: `order-${order.id}`,
        }
      : {
          title: "Order approved",
          body: `${order.credits} credits were added to your balance. Thank you!`,
          url: "/dashboard",
          tag: `order-${order.id}`,
        };
  }

  const reason = order.decline_reason?.trim();
  return language === "fil"
    ? {
        title: "Hindi naaprubahan ang order",
        body: reason ? `Order #${order.id}: ${reason}` : `Hindi naaprubahan ang order #${order.id}.`,
        url: "/buy",
        tag: `order-${order.id}`,
      }
    : {
        title: "Order not approved",
        body: reason ? `Order #${order.id}: ${reason}` : `Order #${order.id} was not approved.`,
        url: "/buy",
        tag: `order-${order.id}`,
      };
}
