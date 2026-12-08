import Link from "next/link";
import { ScanFace, Sun } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RoutineTabs } from "@/components/routine-tabs";
import type { SkinReportData } from "@/lib/types";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { characteristicLabel } from "@/lib/skin-terms";
import { IngredientArt } from "@/components/ingredient-art";
import { ingredientSlug } from "@/lib/ingredient-slug";
import { loadIngredientArt } from "@/lib/ingredient-art";
import { addDays, appDateString } from "@/lib/routine";
import { toggleRoutineStep } from "./actions";

export default async function RoutinePage() {
  const language = await getLanguage();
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
          {localized(language, "Your routine will appear here", "Dito lalabas ang rutin mo")}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          {localized(language, "Scan your face and we’ll create a gentle morning and evening routine based on your visible skin condition.", "Kumuha ng larawan at gagawa kami ng banayad na rutin sa umaga at gabi batay sa nakikitang kalagayan ng balat mo.")}
        </p>
        <Link href="/scan" className="mt-6 inline-block">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> {localized(language, "Scan your face", "Kunan ng larawan ang mukha")}
          </Button>
        </Link>
      </Card>
    );
  }

  const data = report.data as SkinReportData;
  const recommendations = data.recommendations ?? [];
  const ingredientArt = await loadIngredientArt(
    supabase,
    recommendations.map((item) => item.ingredient),
  );

  const today = appDateString();

  const { data: routineLogs } = await supabase
    .from("routine_logs")
    .select("log_date, step_key")
    .gte("log_date", addDays(today, -14))
    .lte("log_date", today)
    .order("log_date", { ascending: false });

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-3xl font-semibold">{localized(language, "Skincare routine", "Rutin sa pangangalaga ng balat")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "Based on your latest analysis. Add only one new product at a time.", "Batay sa pinakabagong pagsusuri. Magdagdag lamang ng isang bagong produkto sa bawat pagkakataon.")}
        </p>
      </header>

      <Card>
        <h2 className="mb-1 font-display text-xl font-semibold">{localized(language, "Your routine steps", "Mga hakbang sa iyong rutin")}</h2>
        <p className="mb-4 text-sm text-muted-foreground">{localized(language, "Choose Morning or Evening to see the suggested steps.", "Piliin ang Umaga o Gabi para makita ang mga mungkahing hakbang.")}</p>
        <RoutineTabs
          morning={data.morning_routine ?? []}
          evening={data.evening_routine ?? []}
          logs={routineLogs ?? []}
          today={today}
          onToggle={toggleRoutineStep}
        />
      </Card>

      {recommendations.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-lg font-semibold">{localized(language, "Suggested ingredients", "Mga mungkahing sangkap")}</h2>
          <div className="space-y-2">
            {recommendations.map((recommendation, index) => (
              <details key={`${recommendation.ingredient}-${index}`} className="group rounded-2xl border border-border bg-card px-4 py-3 shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-center gap-3">
                    <IngredientArt
                      slug={ingredientSlug(recommendation.ingredient)}
                      name={recommendation.ingredient}
                      imageUrl={ingredientArt[ingredientSlug(recommendation.ingredient)]}
                      className="size-10"
                    />
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate">{recommendation.ingredient}</span>
                      {recommendation.for && (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                          {characteristicLabel(recommendation.for, language)}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="text-xs font-normal text-muted-foreground group-open:hidden">{localized(language, "Select for explanation", "Pindutin para sa paliwanag")}</span>
                  <span className="hidden text-xs font-normal text-muted-foreground group-open:inline">{localized(language, "Hide explanation", "Itago ang paliwanag")}</span>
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
        <h2 className="font-display text-lg font-semibold">{localized(language, "Gentle skincare reminders", "Paalala sa banayad na pangangalaga")}</h2>
        <ul className="mt-2 space-y-2 text-sm text-muted-foreground">
          <li>• {localized(language, "Patch test a new product on your inner arm and wait 24–48 hours.", "Subukan muna ang bagong produkto sa loob ng braso at maghintay ng 24–48 oras.")}</li>
          <li>• {localized(language, "Introduce active ingredients one at a time; do not use several at once.", "Isa-isang ipakilala ang mga aktibong sangkap; huwag gumamit ng marami nang sabay-sabay.")}</li>
          <li>• {localized(language, "Stop using anything that causes stinging, burning, or a rash.", "Itigil ang paggamit ng anumang nagdudulot ng hapdi, paso, o pantal.")}</li>
          <li>• {localized(language, "Consult a dermatologist if concerns persist or are severe.", "Magpatingin sa dermatologist kung nagpapatuloy o malubha ang mga alalahanin.")}</li>
        </ul>
      </Card>
    </div>
  );
}
