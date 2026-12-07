import Link from "next/link";
import { ArrowRight, LineChart, ScanFace } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
          No progress to show yet
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Your scans will appear here as a timeline. Rescan after 7, 15, or 30 days
          to compare visible changes.
        </p>
        <Link href="/scan" className="mt-6 inline-block">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> Scan my face
          </Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Skin progress</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {reports.length} scan{reports.length === 1 ? "" : "s"} recorded. Keep
          lighting and angles consistent for the best comparison.
        </p>
      </div>

      <div className="space-y-4">
        {reports.map((r, idx) => {
          const data = r.data as SkinReportData;
          const isLatest = idx === 0;
          return (
            <div key={r.id} className="relative pl-8">
              <span className="absolute left-0 top-2 grid h-5 w-5 place-items-center rounded-full border-2 border-primary bg-background" />
              {idx !== reports.length - 1 && (
                <span className="absolute left-[9px] top-7 h-full w-0.5 bg-border" />
              )}
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p className="font-display text-lg font-semibold">
                      {formatDate(r.created_at)}
                    </p>
                    {isLatest && <Badge className="bg-secondary/40 text-primary">Latest</Badge>}
                  </div>
                  <Link href={`/analysis?id=${r.id}`}>
                    <Button variant="ghost" size="sm">
                      View <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                  {r.summary}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {data.characteristics?.slice(0, 5).map((c) => (
                    <span
                      key={c.name}
                      className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs capitalize"
                    >
                      {c.name}: {c.severity}
                    </span>
                  ))}
                </div>
              </Card>
            </div>
          );
        })}
      </div>

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        Visible changes in photos do not prove clinical improvement. These are
        visual estimates only.
      </p>
    </div>
  );
}
