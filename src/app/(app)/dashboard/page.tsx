import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Sun,
  Ticket,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RoutineStreakCard } from "@/components/routine-streak-card";
import { addDays, appDateString } from "@/lib/routine";
import { formatDate, daysBetween } from "@/lib/utils";
import type { SkinReportData } from "@/lib/types";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { characteristicLabel } from "@/lib/skin-terms";
import { CreditsWelcomeNotice } from "@/components/credits-welcome-notice";

export default async function DashboardPage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, username, is_admin, scan_credits, credits_welcome_seen")
    .eq("id", user!.id)
    .maybeSingle();

  if (profileError) {
    console.error("Could not load the dashboard profile, including welcome-notice state", profileError);
  }

  const { data: trialCredit, error: trialCreditError } = await supabase
    .from("credit_ledger")
    .select("delta")
    .eq("user_id", user!.id)
    .eq("reason", "trial")
    .eq("delta", 2)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (trialCreditError) {
    console.error("Could not check the signed-in user's signup credit grant", trialCreditError);
  }

  let showCreditsWelcome = false;
  if (trialCredit && profile && !profile.credits_welcome_seen) {
    const { data: marked, error: markError } = await supabase.rpc("mark_credits_welcome_seen");
    if (markError) {
      console.error("Could not mark the welcome-credit notice as seen", markError);
    } else {
      showCreditsWelcome = marked === true;
    }
  }

  // Ang RLS ay nagpapakita ng lahat ng order sa admin, kaya siya lang ang
  // makakakuha ng totoong bilang dito.
  let pendingOrders: number | null = null;
  if (profile?.is_admin) {
    const { count } = await supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    pendingOrders = count ?? 0;
  }

  const { data: latest } = await supabase
    .from("reports")
    .select("id, summary, data, created_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { count: scanCount } = await supabase
    .from("scans")
    .select("*", { count: "exact", head: true });

  const report = latest?.data as SkinReportData | undefined;
  const lastScanDate = latest?.created_at ? new Date(latest.created_at) : null;
  const nextScan = lastScanDate
    ? new Date(lastScanDate.getTime() + 7 * 24 * 60 * 60 * 1000)
    : null;
  const daysToNext = nextScan ? daysBetween(new Date(), nextScan) : null;

  const firstName = (profile?.full_name || profile?.username || "there")
    .split(" ")[0];

  const totalSteps =
    (report?.morning_routine?.length ?? 0) + (report?.evening_routine?.length ?? 0);

  const today = appDateString();

  const { data: routineLogs } = await supabase
    .from("routine_logs")
    .select("log_date")
    .gte("log_date", addDays(today, -30))
    .lte("log_date", today);

  const routineDates = (routineLogs ?? []).map((log) => log.log_date as string);

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">{localized(language, "Welcome back", "Maligayang pagbabalik")}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold">
            {localized(language, `Hello, ${firstName} 👋`, `Kumusta, ${firstName} 👋`)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(language, "Here’s an overview of your skincare.", "Narito ang buod ng iyong pag-aalaga sa balat.")}
          </p>
        </div>
        <Link href="/scan">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> {localized(language, "Start a skin scan", "Simulan ang pagkuha ng larawan")}
          </Button>
        </Link>
      </div>

      {pendingOrders !== null && (
        <Card className="flex flex-col gap-4 border-primary/40 bg-primary/5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-primary">
                {localized(language, "Admin", "Admin")}
              </p>
              <p className="font-display text-lg font-semibold">
                {pendingOrders === 0
                  ? localized(language, "No orders waiting", "Walang order na hinihintay")
                  : localized(
                      language,
                      `${pendingOrders} order${pendingOrders === 1 ? "" : "s"} waiting for review`,
                      `${pendingOrders} order ang hinihintay ang review`,
                    )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/orders">
              <Button size="sm">
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                {localized(language, "Open orders", "Buksan ang orders")}
              </Button>
            </Link>
            <Link href="/admin/vouchers">
              <Button size="sm" variant="outline">
                <Ticket className="h-4 w-4" aria-hidden="true" />
                {localized(language, "Vouchers", "Mga voucher")}
              </Button>
            </Link>
          </div>
        </Card>
      )}

      {showCreditsWelcome && <CreditsWelcomeNotice />}

      {totalSteps > 0 && (
        <RoutineStreakCard logDates={routineDates} totalSteps={totalSteps} today={today} />
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="flex items-center gap-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-secondary/30 text-primary">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">{localized(language, "Last scan", "Huling kuha ng larawan")}</p>
            <p className="font-display text-lg font-semibold">
              {formatDate(lastScanDate, language)}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent/40 text-accent-foreground">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">{localized(language, "Total scans", "Kabuuang bilang ng mga kuha")}</p>
            <p className="font-display text-lg font-semibold">{scanCount ?? 0}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 border-primary/30 bg-primary/5">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/15 text-primary">
            <Wallet className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">{localized(language, "Credit balance", "Balanse ng credit")}</p>
            <p className="font-display text-lg font-semibold">
              {profile?.scan_credits ?? 0} {localized(language, "credits", "credit")}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-highlight/40 text-primary">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">{localized(language, "Next recommended scan", "Susunod na inirerekomendang kuha")}</p>
            <p className="font-display text-lg font-semibold">
              {nextScan
                ? daysToNext && daysToNext > 0
                  ? localized(language, `in ${daysToNext} days`, `sa loob ng ${daysToNext} araw`)
                  : localized(language, "Ready for your next scan", "Maaari nang kumuha ngayon")
                : "—"}
            </p>
          </div>
        </Card>
      </div>

      {report ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold">
                  {localized(language, "Latest analysis", "Pinakabagong pagsusuri")}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {formatDate(latest?.created_at, language)}
                </p>
              </div>
              {report.skin_type_guess && (
                <Badge>{report.skin_type_guess}</Badge>
              )}
            </div>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              {report.overall_summary}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {report.characteristics?.slice(0, 6).map((c) => (
                <span
                  key={c.name}
                  className="rounded-full border border-border bg-muted px-3 py-1 text-xs text-foreground"
                >
                  {characteristicLabel(c.name, language)}
                </span>
              ))}
            </div>
            <Link href="/analysis" className="mt-6 inline-block">
              <Button variant="outline">
                {localized(language, "View full report", "Tingnan ang buong ulat")} <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </Card>

          <Card>
            <div className="flex items-center gap-2">
              <Sun className="h-5 w-5 text-highlight" />
              <h2 className="font-display text-lg font-semibold">
                {localized(language, "Recommended routine", "Inirerekomendang rutin")}
              </h2>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {localized(language, "Morning", "Umaga")}
                </p>
                <ul className="mt-1 space-y-1 text-sm">
                  {report.morning_routine?.slice(0, 4).map((s, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-primary">•</span> {s}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {localized(language, "Evening", "Gabi")}
                </p>
                <ul className="mt-1 space-y-1 text-sm">
                  {report.evening_routine?.slice(0, 4).map((s, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-primary">•</span> {s}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <Link href="/routine" className="mt-6 inline-block">
              <Button variant="outline" size="sm">
                {localized(language, "Full routine", "Buong rutin")} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </Card>
        </div>
      ) : (
        <Card className="text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-secondary/30 text-primary">
            <ScanFace className="h-8 w-8" />
          </div>
          <h2 className="mt-4 font-display text-xl font-semibold">
            {localized(language, "Your first skin scan is ready", "Handa na ang unang pagkuha ng larawan mo")}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {localized(language, "Complete a guided 30-second face scan to receive your first visual skin analysis and personalized routine.", "Kumpletuhin ang may gabay na 30-segundong pagkuha ng larawan ng mukha para matanggap ang unang biswal na pagsusuri sa balat at personal na rutin.")}
          </p>
          <Link href="/scan" className="mt-6 inline-block">
            <Button size="lg">
              <ScanFace className="h-4 w-4" /> {localized(language, "Scan your face", "Kunan ng larawan ang mukha")}
            </Button>
          </Link>
        </Card>
      )}

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        {localized(language, "SkinSight AI by Bebet provides visual estimates only—not a medical diagnosis. Consult a dermatologist if concerns persist or are severe.", "Biswal na pagtataya lamang ang ibinibigay ng SkinSight AI by Bebet—hindi ito medikal na diyagnosis. Kumonsulta sa dermatologist kung nagpapatuloy o malubha ang mga alalahanin.")}
      </p>
    </div>
  );
}
