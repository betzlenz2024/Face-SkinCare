import Link from "next/link";
import { ArrowRight, LineChart, ScanFace } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProgressInsights } from "@/components/progress-insights";
import { AdherenceCard } from "@/components/adherence-card";
import { ScanAdherenceCard } from "@/components/scan-adherence-card";
import { addDays, appDateString } from "@/lib/routine";
import { formatDate } from "@/lib/utils";
import type { SkinReportData } from "@/lib/types";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { characteristicLabel } from "@/lib/skin-terms";

export default async function ProgressPage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const { data: reports } = await supabase
    .from("reports")
    .select("id, summary, data, created_at")
    .order("created_at", { ascending: false })
    .limit(30);

  if (!reports || reports.length === 0) {
    return (
      <Card className="text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-secondary/30 text-primary">
          <LineChart className="h-8 w-8" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold">
          {localized(language, "No progress to show yet", "Wala pang progress na maipapakita")}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          {localized(language, "Reports will appear here in date order. Scan again in a few days to compare estimates.", "Lalabas dito ang mga report ayon sa petsa. Mag-scan ulit pagkalipas ng ilang araw para maikumpara ang estimates.")}
        </p>
        <Link href="/scan" className="mt-6 inline-block">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> {localized(language, "Scan your face", "I-scan ang mukha")}
          </Button>
        </Link>
      </Card>
    );
  }

  const progressReports = reports.map((report) => ({
    ...report,
    data: report.data as SkinReportData,
  }));

  const today = appDateString();
  const latestRoutine = progressReports[0]?.data;
  const expectedSteps =
    (latestRoutine?.morning_routine?.length ?? 0) + (latestRoutine?.evening_routine?.length ?? 0);

  const { data: routineLogs } = await supabase
    .from("routine_logs")
    .select("log_date, step_key")
    .gte("log_date", addDays(today, -28))
    .lte("log_date", today);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-semibold">{localized(language, "Skin progress", "Progress ng balat")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, `${reports.length} reports recorded. Try to use similar lighting and angles for each scan.`, `Naitala ang ${reports.length} ulat. Subukang gumamit ng magkatulad na ilaw at anggulo sa bawat pagkuha ng larawan.`)}
        </p>
      </header>

      {expectedSteps > 0 && (
        <>
          <AdherenceCard logs={routineLogs ?? []} expectedSteps={expectedSteps} today={today} />
          <ScanAdherenceCard
            reports={progressReports}
            logs={routineLogs ?? []}
            expectedSteps={expectedSteps}
          />
        </>
      )}

      <ProgressInsights reports={progressReports} language={language} />

      <section aria-labelledby="scan-history-title" className="space-y-4">
        <div>
          <h2 id="scan-history-title" className="font-display text-xl font-semibold">{localized(language, "Scan history", "History ng mga scan")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{localized(language, "Select a report to view the full analysis.", "Pumili ng report para makita ang buong analysis.")}</p>
        </div>

        <div className="space-y-3">
          {progressReports.map((report, index) => {
            const isLatest = index === 0;
            return (
              <div key={report.id} className="relative pl-7">
                <span className="absolute left-0 top-3 grid h-4 w-4 place-items-center rounded-full border-2 border-primary bg-background" aria-hidden="true" />
                {index !== progressReports.length - 1 && (
                  <span className="absolute left-[7px] top-7 h-full w-0.5 bg-border" aria-hidden="true" />
                )}
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="font-display text-base font-semibold">{formatDate(report.created_at, language)}</p>
                      {isLatest && <Badge className="bg-secondary/40 text-primary">{localized(language, "Latest", "Pinakabago")}</Badge>}
                    </div>
                    <Link href={`/analysis?id=${report.id}`}>
                      <Button variant="ghost" size="sm">
                        {localized(language, "View report", "Tingnan ang report")} <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                  {report.summary && (
                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                      {report.summary}
                    </p>
                  )}
                  {report.data.characteristics?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {report.data.characteristics.slice(0, 5).map((item, itemIndex) => (
                        <span key={`${item.name}-${itemIndex}`} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs">
                          <span>{characteristicLabel(item.name, language)}</span>
                          <SeverityBadge severity={item.severity} language={language} />
                        </span>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            );
          })}
        </div>
      </section>

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
        {localized(language, "These are AI estimates based on visible characteristics in each scan. Changes between reports do not prove clinical improvement or worsening. Lighting, angle, and image quality can also affect results.", "Estimate lang ito ng AI base sa nakita sa bawat scan. Hindi ito proof na gumaling o lumala ang balat. Puwedeng maapektuhan ang resulta ng ilaw, anggulo, at quality ng larawan.")}
      </p>
    </div>
  );
}
