import Link from "next/link";
import { ScanFace, Sun } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RoutineTabs } from "@/components/routine-tabs";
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
          Dito lalabas ang rutin mo
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          Kumuha ng larawan at gagawa kami ng banayad na rutin sa umaga at gabi batay sa nakikitang kalagayan ng balat mo.
        </p>
        <Link href="/scan" className="mt-6 inline-block">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> Kunan ng larawan ang mukha
          </Button>
        </Link>
      </Card>
    );
  }

  const data = report.data as SkinReportData;
  const recommendations = data.recommendations ?? [];

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-3xl font-semibold">Rutin sa pangangalaga ng balat</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Batay sa pinakabagong pagsusuri. Magdagdag lamang ng isang bagong produkto sa bawat pagkakataon.
        </p>
      </header>

      <Card>
        <h2 className="mb-1 font-display text-xl font-semibold">Mga hakbang sa iyong rutin</h2>
        <p className="mb-4 text-sm text-muted-foreground">Piliin ang Umaga o Gabi para makita ang mga mungkahing hakbang.</p>
        <RoutineTabs
          morning={data.morning_routine ?? []}
          evening={data.evening_routine ?? []}
        />
      </Card>

      {recommendations.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-lg font-semibold">Mga mungkahing sangkap</h2>
          <div className="space-y-2">
            {recommendations.map((recommendation, index) => (
              <details key={`${recommendation.ingredient}-${index}`} className="group rounded-2xl border border-border bg-card px-4 py-3 shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-details-marker]:hidden">
                  <span>{recommendation.ingredient}</span>
                  <span className="text-xs font-normal text-muted-foreground group-open:hidden">Pindutin para sa paliwanag</span>
                  <span className="hidden text-xs font-normal text-muted-foreground group-open:inline">Itago ang paliwanag</span>
                </summary>
                <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">
                  {recommendation.why}
                </p>
              </details>
            ))}
          </div>
        </section>
      )}

      <Card className="bg-secondary/10 p-5">
        <h2 className="font-display text-lg font-semibold">Paalala sa banayad na pangangalaga</h2>
        <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
          <li>• Subukan muna ang bagong produkto sa loob ng braso at maghintay ng 24–48 oras.</li>
          <li>• Isa-isang ipakilala ang mga aktibong sangkap; huwag gumamit ng marami nang sabay-sabay.</li>
          <li>• Itigil ang paggamit ng anumang nagdudulot ng hapdi, paso, o pantal.</li>
          <li>• Magpatingin sa dermatologist kung nagpapatuloy o malubha ang mga alalahanin.</li>
        </ul>
      </Card>
    </div>
  );
}
