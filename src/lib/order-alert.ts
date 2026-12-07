import { createAdminClient } from "@/lib/supabase/admin";
import { isPushConfigured, sendPush } from "@/lib/push";

export type OrderRecord = {
  id: number;
  user_id: string;
  pack_id: string;
  price_php: number;
  credits: number;
};

export function orderAlertCopy(order: OrderRecord, username: string) {
  return {
    title: `Bagong order #${order.id}`,
    body: `₱${order.price_php} → ${order.credits} credits · ${username}`,
    url: "/admin/orders",
    tag: `order-${order.id}`,
  };
}

/** Supabase Database Webhook (orders INSERT) → push sa mga admin. */
export async function handleOrderAlert(request: Request) {
  const secret = process.env.ORDER_WEBHOOK_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let payload: { type?: string; record?: OrderRecord } & Partial<OrderRecord>;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  if (payload.type && payload.type !== "INSERT") {
    return Response.json({ skipped: "not an insert" });
  }

  const record = (payload.record ?? payload) as OrderRecord;
  if (!record?.id) return Response.json({ error: "no order record" }, { status: 400 });

  if (!isPushConfigured()) {
    console.warn("order alert skipped: VAPID keys missing");
    return Response.json({ skipped: "push not configured" });
  }

  const admin = createAdminClient();
  if (!admin) {
    console.error("order alert failed: SUPABASE_SERVICE_ROLE_KEY missing");
    return Response.json({ error: "service role key missing" }, { status: 500 });
  }

  const { data: admins, error: adminError } = await admin
    .from("profiles")
    .select("id")
    .eq("is_admin", true);
  if (adminError) return Response.json({ error: adminError.message }, { status: 500 });

  const adminIds = (admins ?? []).map((row) => row.id as string);
  if (!adminIds.length) {
    console.warn("order alert skipped: no profile has is_admin = true");
    return Response.json({ sent: 0, reason: "no admins" });
  }

  const { data: subscriptions, error: subscriptionsError } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .in("user_id", adminIds)
    .eq("order_alerts", true);
  if (subscriptionsError) {
    console.error("order alert failed reading subscriptions:", subscriptionsError.message);
    return Response.json({ error: subscriptionsError.message }, { status: 500 });
  }
  if (!subscriptions?.length) {
    console.warn("order alert skipped: no admin subscription has order_alerts = true");
    return Response.json({ sent: 0, reason: "no admin subscriptions" });
  }

  const { data: buyer } = await admin
    .from("profiles")
    .select("username")
    .eq("id", record.user_id)
    .maybeSingle();

  const copy = orderAlertCopy(record, (buyer?.username as string) ?? "user");

  let sent = 0;
  let removed = 0;
  for (const subscription of subscriptions) {
    const result = await sendPush(
      {
        endpoint: subscription.endpoint as string,
        p256dh: subscription.p256dh as string,
        auth: subscription.auth as string,
      },
      copy,
    );
    if (result.ok) {
      sent += 1;
    } else if (result.gone) {
      await admin.from("push_subscriptions").delete().eq("id", subscription.id);
      removed += 1;
    }
  }

  console.log(`order #${record.id}: sent=${sent} removed=${removed} of ${subscriptions.length}`);
  return Response.json({ sent, removed });
}
