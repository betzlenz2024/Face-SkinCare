import Link from "next/link";
import { ScanFace, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import type { SkinReportData } from "@/lib/types";

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const { id } = await searchParams;
  const supabase = await createClient();

  const columns = "id, summary, data, created_at, model";
  const { data: report } = id
    ? await supabase
        .from("reports")
        .select(columns)
        .eq("id", id)
        .maybeSingle()
    : await supabase
        .from("reports")
        .select(columns)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

  if (!report) {
    return (
      <Card className="text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-secondary/30 text-primary">
          <Sparkles className="h-8 w-8" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold">
          No analysis yet
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Complete a guided scan to receive your first visual skin analysis.
        </p>
        <Link href="/scan" className="mt-6 inline-block">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> Scan my face
          </Button>
        </Link>
      </Card>
    );
  }

  const data = report.data as SkinReportData;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-3xl font-semibold">My skin analysis</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Scanned on {formatDate(report.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.skin_type_guess && <Badge>{data.skin_type_guess}</Badge>}
          {report.model && <Badge>Model: {report.model}</Badge>}
        </div>
      </div>

      <Card>
        <h2 className="font-display text-lg font-semibold">Overview</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {data.overall_summary}
        </p>
      </Card>

      <div>
        <h2 className="mb-3 font-display text-xl font-semibold">
          Visible characteristics
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {data.characteristics?.map((c) => (
            <div key={c.name} className="card-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium capitalize">{c.name}</span>
                <SeverityBadge severity={c.severity} />
              </div>
              <div className="mt-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Confidence</span>
                  <span>{Math.round((c.confidence ?? 0) * 100)}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary/70"
                    style={{
                      width: `${Math.min(100, Math.max(0, (c.confidence ?? 0) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {data.areas?.length > 0 && (
        <div>
          <h2 className="mb-3 font-display text-xl font-semibold">
            Observations by area
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.areas.map((a, i) => (
              <div key={`${a.area}-${i}`} className="card-surface p-4">
                <p className="font-medium capitalize">{a.area}</p>
                <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                  {a.observations.map((o, j) => (
                    <li key={j} className="flex gap-2">
                      <span className="text-primary">•</span> {o}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {data.recommendations?.length > 0 && (
        <Card>
          <h2 className="font-display text-lg font-semibold">
            Suggested ingredients
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {data.recommendations.map((r, i) => (
              <div key={i} className="rounded-xl border border-border bg-muted/40 p-3">
                <p className="text-sm font-semibold capitalize">{r.ingredient}</p>
                <p className="mt-1 text-sm text-muted-foreground">{r.why}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        {data.disclaimer ||
          "These are visual estimates only and not a medical diagnosis. Please consult a dermatologist for persistent or severe concerns."}
      </p>
    </div>
  );
}
