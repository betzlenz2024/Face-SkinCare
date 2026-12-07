import { createAdminClient } from "@/lib/supabase/admin";
import { sendPush } from "@/lib/push";
import { orderStatusCopy, type ReviewedOrder } from "@/lib/order-status-copy";

export type { ReviewedOrder };

/** Ipadala sa lahat ng device ng bumili. Bumalik ang bilang ng napadalhan. */
export async function sendOrderStatusPush(order: ReviewedOrder) {
  const admin = createAdminClient();
  if (!admin) return { sent: 0, removed: 0, reason: "service role key missing" };

  const { data: subscriptions, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, language")
    .eq("user_id", order.user_id);
  if (error) return { sent: 0, removed: 0, reason: error.message };
  if (!subscriptions?.length) return { sent: 0, removed: 0, reason: "no subscriptions" };

  let sent = 0;
  let removed = 0;
  for (const subscription of subscriptions) {
    const language = subscription.language === "fil" ? "fil" : "en";
    const result = await sendPush(
      {
        endpoint: subscription.endpoint as string,
        p256dh: subscription.p256dh as string,
        auth: subscription.auth as string,
      },
      orderStatusCopy(order, language),
    );
    if (result.ok) {
      sent += 1;
    } else if (result.gone) {
      await admin.from("push_subscriptions").delete().eq("id", subscription.id);
      removed += 1;
    }
  }

  return { sent, removed };
}
