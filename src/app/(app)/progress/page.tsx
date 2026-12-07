import Link from "next/link";
import { ArrowRight, LineChart, ScanFace } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProgressInsights } from "@/components/progress-insights";
import { formatDate } from "@/lib/utils";
import type { SkinReportData } from "@/lib/types";

export default async function ProgressPage() {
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
          Wala pang maipapakitang pagbabago
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Lalabas dito ang mga ulat ayon sa petsa. Kumuha muli ng larawan pagkalipas ng ilang araw para maihambing ang mga pagtataya.
        </p>
        <Link href="/scan" className="mt-6 inline-block">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> Kunan ng larawan ang mukha
          </Button>
        </Link>
      </Card>
    );
  }

  const progressReports = reports.map((report) => ({
    ...report,
    data: report.data as SkinReportData,
  }));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-semibold">Pagbabago ng balat</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Naitala ang {reports.length} ulat. Subukang gumamit ng magkatulad na ilaw at anggulo sa bawat pagkuha ng larawan.
        </p>
      </header>

      <ProgressInsights reports={progressReports} />

      <section aria-labelledby="scan-history-title" className="space-y-4">
        <div>
          <h2 id="scan-history-title" className="font-display text-xl font-semibold">Kasaysayan ng mga scan</h2>
          <p className="mt-1 text-sm text-muted-foreground">Piliin ang isang ulat para makita ang buong pagsusuri.</p>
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
                      <p className="font-display text-base font-semibold">{formatDate(report.created_at)}</p>
                      {isLatest && <Badge className="bg-secondary/40 text-primary">Pinakabago</Badge>}
                    </div>
                    <Link href={`/analysis?id=${report.id}`}>
                      <Button variant="ghost" size="sm">
                        Tingnan ang ulat <ArrowRight className="h-3.5 w-3.5" />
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
                          <span className="capitalize">{item.name}</span>
                          <SeverityBadge severity={item.severity} />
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
        Mga pagtataya lamang ng AI ang mga ito, batay sa nakikitang katangian sa bawat scan. Hindi patunay ng klinikal na pagbuti o paglala ang pagbabago sa mga ulat. Maaari ring maapektuhan ang resulta ng ilaw, anggulo, at kalidad ng larawan.
      </p>
    </div>
  );
}
