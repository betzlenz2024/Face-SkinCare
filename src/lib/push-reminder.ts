import { createAdminClient } from "@/lib/supabase/admin";
import { appDateString } from "@/lib/routine";
import { isPushConfigured, sendPush } from "@/lib/push";

type Period = "morning" | "evening";

const COPY: Record<Period, Record<"fil" | "en", { title: string; body: string }>> = {
  morning: {
    fil: { title: "Oras na para sa rutin mo", body: "Isang tap lang para i-check ang mga hakbang ngayong umaga." },
    en: { title: "Time for your routine", body: "One tap to check off this morning's steps." },
  },
  evening: {
    fil: { title: "Bago matulog", body: "Kumpletuhin ang gabi mong rutin — isang tap lang." },
    en: { title: "Before bed", body: "Finish your evening routine — it takes one tap." },
  },
};

function manilaHour(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Manila",
      hour: "2-digit",
      hour12: false,
    }).format(now),
  );
}

export function reminderPeriodForHour(hour: number): Period | null {
  if (hour >= 6 && hour <= 10) return "morning";
  if (hour >= 18 && hour <= 22) return "evening";
  return null;
}

export async function handleReminderRequest(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!isPushConfigured()) return Response.json({ skipped: "push not configured" });

  const hour = manilaHour();
  const period = reminderPeriodForHour(hour);
  if (!period) return Response.json({ skipped: "outside reminder window", hour });

  const admin = createAdminClient();
  if (!admin) return Response.json({ error: "service role key missing" }, { status: 500 });

  const column = period === "morning" ? "morning_reminder" : "evening_reminder";
  const { data: subscriptions } = await admin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, language")
    .eq(column, true);

  if (!subscriptions?.length) return Response.json({ period, sent: 0, reason: "no subscriptions" });

  const userIds = [...new Set(subscriptions.map((row) => row.user_id as string))];
  const { data: logs } = await admin
    .from("routine_logs")
    .select("user_id, period")
    .eq("log_date", appDateString())
    .in("user_id", userIds);

  const alreadyDone = new Set(
    (logs ?? []).filter((log) => log.period === period).map((log) => log.user_id as string),
  );

  let sent = 0;
  let skipped = 0;
  let removed = 0;

  for (const subscription of subscriptions) {
    if (alreadyDone.has(subscription.user_id as string)) {
      skipped += 1;
      continue;
    }

    const copy = COPY[period][subscription.language === "en" ? "en" : "fil"];
    const result = await sendPush(
      {
        endpoint: subscription.endpoint as string,
        p256dh: subscription.p256dh as string,
        auth: subscription.auth as string,
      },
      { ...copy, url: "/routine", tag: `routine-${period}` },
    );

    if (result.ok) sent += 1;
    else if (result.gone) {
      await admin.from("push_subscriptions").delete().eq("id", subscription.id);
      removed += 1;
    }
  }

  return Response.json({ period, sent, skipped, removed });
}
