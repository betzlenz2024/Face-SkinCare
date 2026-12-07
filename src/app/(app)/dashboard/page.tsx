import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  ScanFace,
  Sparkles,
  Sun,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate, daysBetween } from "@/lib/utils";
import type { SkinReportData } from "@/lib/types";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, username")
    .eq("id", user!.id)
    .maybeSingle();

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

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">Welcome back</p>
          <h1 className="mt-1 font-display text-3xl font-semibold">
            Hi, {firstName} 👋
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Here is a snapshot of your skin journey.
          </p>
        </div>
        <Link href="/scan">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> Start a scan
          </Button>
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-secondary/30 text-primary">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">Last scan</p>
            <p className="font-display text-lg font-semibold">
              {formatDate(lastScanDate)}
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent/40 text-accent-foreground">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">Total scans</p>
            <p className="font-display text-lg font-semibold">{scanCount ?? 0}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-highlight/40 text-primary">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">Next suggested scan</p>
            <p className="font-display text-lg font-semibold">
              {nextScan
                ? daysToNext && daysToNext > 0
                  ? `in ${daysToNext} day${daysToNext === 1 ? "" : "s"}`
                  : "Ready now"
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
                  Latest analysis
                </h2>
                <p className="text-xs text-muted-foreground">
                  {formatDate(latest?.created_at)}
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
                  className="rounded-full border border-border bg-muted px-3 py-1 text-xs capitalize text-foreground"
                >
                  {c.name}
                </span>
              ))}
            </div>
            <Link href="/analysis" className="mt-6 inline-block">
              <Button variant="outline">
                View full report <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </Card>

          <Card>
            <div className="flex items-center gap-2">
              <Sun className="h-5 w-5 text-highlight" />
              <h2 className="font-display text-lg font-semibold">
                Recommended routine
              </h2>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Morning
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
                  Evening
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
                Full routine <ArrowRight className="h-3.5 w-3.5" />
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
            Your first scan awaits
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Complete a guided 30-second facial scan to get your first visual skin
            analysis and personalized routine.
          </p>
          <Link href="/scan" className="mt-6 inline-block">
            <Button size="lg">
              <ScanFace className="h-4 w-4" /> Scan my face
            </Button>
          </Link>
        </Card>
      )}

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        SkinSight AI provides visual estimates only — not a medical diagnosis.
        For persistent or severe concerns, please consult a dermatologist.
      </p>
    </div>
  );
}
