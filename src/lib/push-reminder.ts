import { createAdminClient } from "@/lib/supabase/admin";
import { appDateString, normalizeRoutine, routineStepKey } from "@/lib/routine";
import { isPushConfigured, sendPush } from "@/lib/push";
import type { RoutineItem } from "@/lib/types";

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

export function pendingRoutineStepCount(
  period: Period,
  routine: RoutineItem[] | null | undefined,
  completedStepKeys: Iterable<string>,
) {
  const completed = new Set(completedStepKeys);
  return normalizeRoutine(routine).filter((_, index) => !completed.has(routineStepKey(period, index))).length;
}

function reminderCopy(period: Period, language: "fil" | "en", pendingSteps: number) {
  const copy = COPY[period][language];
  const suffix = language === "en"
    ? `${pendingSteps} step${pendingSteps === 1 ? "" : "s"} left.`
    : `${pendingSteps} step pa ang natitira.`;
  return { ...copy, body: `${copy.body} ${suffix}` };
}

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

/**
 * At-most-once: minarkahan bago ipadala, kaya hindi ito tumitingin sa
 * kasalukuyang send — tumitingin lang kung naipadala na ngayong araw/period.
 */
export function shouldSendReminder(
  lastSentDate: string | null,
  lastSentPeriod: string | null,
  today: string,
  period: Period,
): boolean {
  return lastSentDate !== today || lastSentPeriod !== period;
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
  const { data: subscriptions, error: subscriptionsError } = await admin
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, language, last_sent_date, last_sent_period")
    .eq(column, true);

  // Kung wala pa ang migration 0006, dito lalabas — sa halip na mag-ulat ng
  // "no subscriptions" at manahimik.
  if (subscriptionsError) {
    return Response.json({ error: subscriptionsError.message }, { status: 500 });
  }

  if (!subscriptions?.length) return Response.json({ period, sent: 0, reason: "no subscriptions" });

  const userIds = [...new Set(subscriptions.map((row) => row.user_id as string))];
  const { data: logs, error: logsError } = await admin
    .from("routine_logs")
    .select("user_id, period, step_key")
    .eq("log_date", appDateString())
    .in("user_id", userIds);

  // Kung hindi mabasa, huwag magpatuloy — kung hindi, lahat ng may check-in na
  // ay makakatanggap pa rin ng paalala.
  if (logsError) {
    return Response.json({ error: logsError.message }, { status: 500 });
  }

  const completedByUser = new Map<string, Set<string>>();
  for (const log of logs ?? []) {
    if (log.period !== period) continue;
    const userId = log.user_id as string;
    const keys = completedByUser.get(userId) ?? new Set<string>();
    keys.add(log.step_key as string);
    completedByUser.set(userId, keys);
  }

  const { data: reports, error: reportsError } = await admin
    .from("reports")
    .select("user_id, data, created_at")
    .in("user_id", userIds)
    .order("created_at", { ascending: false });

  if (reportsError) {
    return Response.json({ error: reportsError.message }, { status: 500 });
  }

  const latestRoutineByUser = new Map<string, RoutineItem[]>();
  for (const report of reports ?? []) {
    const userId = report.user_id as string;
    if (latestRoutineByUser.has(userId)) continue;
    const data = report.data as { morning_routine?: RoutineItem[]; evening_routine?: RoutineItem[] } | null;
    latestRoutineByUser.set(userId, data?.[`${period}_routine` as "morning_routine" | "evening_routine"] ?? []);
  }

  let sent = 0;
  let skipped = 0;
  let removed = 0;
  let alreadySent = 0;
  const today = appDateString();

  for (const subscription of subscriptions) {
    const userId = subscription.user_id as string;
    const pendingSteps = pendingRoutineStepCount(period, latestRoutineByUser.get(userId), completedByUser.get(userId) ?? []);
    if (pendingSteps === 0) {
      skipped += 1;
      continue;
    }

    if (
      !shouldSendReminder(
        subscription.last_sent_date as string | null,
        subscription.last_sent_period as string | null,
        today,
        period,
      )
    ) {
      alreadySent += 1;
      continue;
    }

    // Atomic claim: kung may kasabay na instance, isa lang ang makakakuha ng row.
    const { data: claimed } = await admin
      .from("push_subscriptions")
      .update({ last_sent_date: today, last_sent_period: period })
      .eq("id", subscription.id)
      .or(`last_sent_date.is.null,last_sent_date.neq.${today},last_sent_period.neq.${period}`)
      .select("id");

    if (!claimed?.length) {
      alreadySent += 1;
      continue;
    }

    const copy = reminderCopy(period, subscription.language === "en" ? "en" : "fil", pendingSteps);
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

  return Response.json({ period, sent, skipped, removed, alreadySent });
}
