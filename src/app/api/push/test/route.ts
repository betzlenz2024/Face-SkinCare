import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPushConfigured, sendPush } from "@/lib/push";
import { HOME_PATH } from "@/lib/routes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Test push para sa sariling device. Sinasagot din ang mga kailangang env var
 * para malaman agad kung saan ang sira — hindi na kailangang maghintay ng
 * bagong order o ng cron.
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const diagnostics = {
    pushConfigured: isPushConfigured(),
    serviceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    webhookSecret: Boolean(process.env.ORDER_WEBHOOK_SECRET),
  };

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ ...diagnostics, error: "SUPABASE_SERVICE_ROLE_KEY is missing" }, { status: 500 });
  }

  const { data: subscriptions, error } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, language, order_alerts")
    .eq("user_id", user.id);
  if (error) {
    return NextResponse.json({ ...diagnostics, error: error.message }, { status: 500 });
  }
  if (!subscriptions?.length) {
    return NextResponse.json({ ...diagnostics, subscriptions: 0, sent: 0, failed: 0 });
  }

  let sent = 0;
  let failed = 0;
  let removed = 0;
  for (const subscription of subscriptions) {
    const filipino = subscription.language === "fil";
    const result = await sendPush(
      {
        endpoint: subscription.endpoint as string,
        p256dh: subscription.p256dh as string,
        auth: subscription.auth as string,
      },
      {
        title: filipino ? "Gumagana ang notification" : "Notifications are working",
        body: filipino
          ? "Ito ang test push mula sa Student AI."
          : "This is a test push from Student AI.",
        url: HOME_PATH,
        tag: "push-test",
      },
    );
    if (result.ok) {
      sent += 1;
    } else if (result.gone) {
      await admin.from("push_subscriptions").delete().eq("id", subscription.id);
      removed += 1;
    } else {
      failed += 1;
    }
  }

  return NextResponse.json({
    ...diagnostics,
    subscriptions: subscriptions.length,
    orderAlerts: subscriptions.some((row) => row.order_alerts === true),
    sent,
    failed,
    removed,
  });
}
