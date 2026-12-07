import Link from "next/link";
import { Moon, ScanFace, Sun } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { SkinReportData } from "@/lib/types";

export default async function RoutinePage() {
  const supabase = await createClient();
  const { data: report } = await supabase
    .from("reports")
    .select("data")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!report) {
    return (
      <Card className="text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-secondary/30 text-primary">
          <Sun className="h-8 w-8" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold">
          Your routine will appear here
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Complete a scan and we&apos;ll build a gentle morning and evening routine
          around your visible skin.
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
      <div>
        <h1 className="font-display text-3xl font-semibold">Skincare routine</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Personalized from your latest analysis. Introduce one new product at a
          time.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2">
            <Sun className="h-5 w-5 text-highlight" />
            <h2 className="font-display text-xl font-semibold">Morning</h2>
          </div>
          <ol className="mt-4 space-y-3">
            {data.morning_routine?.map((step, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <Moon className="h-5 w-5 text-primary" />
            <h2 className="font-display text-xl font-semibold">Evening</h2>
          </div>
          <ol className="mt-4 space-y-3">
            {data.evening_routine?.map((step, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {data.recommendations?.length > 0 && (
        <Card>
          <h2 className="font-display text-lg font-semibold">Why these ingredients</h2>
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

      <Card className="bg-secondary/10">
        <h2 className="font-display text-lg font-semibold">A gentle reminder</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          <li>• Patch-test new products on your inner arm for 24–48 hours first.</li>
          <li>• Introduce one active ingredient at a time, not several at once.</li>
          <li>• Stop using anything that stings, burns, or causes a rash.</li>
          <li>• See a dermatologist for persistent or severe concerns.</li>
        </ul>
      </Card>
    </div>
  );
}
