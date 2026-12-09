import Link from "next/link";
import { ChevronDown, ScanFace, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Badge, SeverityBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import type { SkinReportData } from "@/lib/types";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { characteristicLabel } from "@/lib/skin-terms";
import { IngredientArt } from "@/components/ingredient-art";
import { ingredientSlug } from "@/lib/ingredient-slug";
import { loadIngredientArt } from "@/lib/ingredient-art";
import { ProductFinder } from "@/components/product-finder";

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const language = await getLanguage();
  const { id } = await searchParams;
  const supabase = await createClient();

  const columns = "id, user_id, summary, data, created_at, model";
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
          {localized(language, "No analysis yet", "Wala pang analysis")}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          {localized(language, "Complete a guided skin scan to receive your first visual skin analysis.", "Kumpletuhin ang scan para makita ang unang analysis ng balat mo.")}
        </p>
        <Link href="/scan" className="mt-6 inline-block">
          <Button size="lg">
            <ScanFace className="h-4 w-4" /> {localized(language, "Scan your face", "I-scan ang mukha")}
          </Button>
        </Link>
      </Card>
    );
  }

  const data = report.data as SkinReportData;
  const characteristics = data.characteristics ?? [];
  const areas = data.areas ?? [];
  const recommendations = data.recommendations ?? [];
  const scoringResult = data.skin_scoring ?? (data.perfectcorp ? { provider: "perfectcorp" as const, metrics: data.perfectcorp.metrics } : null);
  const skinMetrics = scoringResult?.metrics ?? [];
  let referenceImageUrl: string | null = null;
  if (scoringResult?.provider === "openai" && scoringResult.reference_image_path?.startsWith(`${report.user_id}/`)) {
    try {
      const { data: signedImage, error } = await supabase.storage
        .from("scan-images")
        .createSignedUrl(scoringResult.reference_image_path, 300);
      if (!error) referenceImageUrl = signedImage?.signedUrl ?? null;
    } catch (error) {
      console.error("OpenAI reference photo signing error:", error);
    }
  }
  const ingredientArt = await loadIngredientArt(
    supabase,
    recommendations.map((item) => item.ingredient),
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">{localized(language, "Analysis report", "Report ng analysis")}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold">{localized(language, "Your skin overview", "Kalagayan ng balat mo")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(language, "Scanned on", "Na-scan noong")} {formatDate(report.created_at, language)}
          </p>
        </div>
        {data.skin_type_guess && <Badge>{data.skin_type_guess}</Badge>}
      </header>

      <nav aria-label={localized(language, "Report shortcuts", "Mga shortcut sa report")} className="flex gap-2 overflow-x-auto pb-1">
        <a href="#buod" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{localized(language, "Summary", "Buod")}</a>
        <a href="#katangian" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{localized(language, "Characteristics", "Feature")}</a>
        {areas.length > 0 && <a href="#obserbasyon" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{localized(language, "Areas", "Mga area")}</a>}
        {recommendations.length > 0 && <a href="#sangkap" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{localized(language, "Ingredients", "Mga sangkap")}</a>}
        <Link href="/routine" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">{localized(language, "Routine", "Routine")}</Link>
        <Link
          href={`/assistant?report=${report.id}&q=${encodeURIComponent(
            localized(
              language,
              "Explain this skin analysis result in simple terms and tell me what to focus on first.",
              "Ipaliwanag ang analysis na ito ng balat ko sa simpleng paraan, tapos sabihin kung ano ang dapat kong unahin.",
            ),
          )}`}
          className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-sm font-medium text-primary hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          {localized(language, "Ask about this result", "Itanong ang result na ito")}
        </Link>
      </nav>

      <Card id="buod" className="scroll-mt-6 border-secondary/60 bg-secondary/15 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-card text-primary">
            <Sparkles className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold">{localized(language, "Summary at a glance", "Buod sa isang tingin")}</h2>
            <p className="mt-2 text-sm leading-relaxed text-foreground">{data.overall_summary}</p>
          </div>
        </div>
        {characteristics.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" aria-label={localized(language, "Some detected characteristics", "Ilang nakitang feature")}>
            {characteristics.slice(0, 3).map((item) => (
              <span key={item.name} className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card px-3 py-1.5 text-sm">
                <span>{characteristicLabel(item.name, language)}</span>
                <SeverityBadge severity={item.severity} language={language} />
              </span>
            ))}
            {characteristics.length > 3 && <a href="#katangian" className="inline-flex items-center rounded-full border border-border/80 bg-card px-3 py-1.5 text-sm text-primary hover:underline">+{characteristics.length - 3} {localized(language, "more", "pa")}</a>}
          </div>
        )}
      </Card>

      {skinMetrics.length > 0 && (
        <section aria-labelledby="skin-scoring-results">
          <h2 id="skin-scoring-results" className="mb-1 font-display text-xl font-semibold">{localized(language, "Skin scan scores", "Skin scan scores")}</h2>
          <p className="mb-3 text-sm text-muted-foreground">
            {scoringResult?.provider === "openai"
              ? localized(language, "Provider: OpenAI. These are approximate visual estimates, not calibrated to Perfect Corp. OpenAI does not provide skin-analysis overlays.", "Provider: OpenAI. Tinatayang visual scores ito at hindi naka-calibrate sa Perfect Corp. Walang skin-analysis overlay ang OpenAI.")
              : localized(language, "Provider: Perfect Corp. Scores and visual overlays are returned by Perfect Corp; higher scores indicate a healthier-looking result.", "Provider: Perfect Corp. Mula sa Perfect Corp ang scores at visual overlays; mas mataas na score ay mas healthy ang itsura ayon sa scan.")}
          </p>
          {scoringResult?.provider === "openai" && (
            <Card className="mb-3 p-4">
              <h3 className="font-medium">{localized(language, "Original front photo reference", "Orihinal na front photo reference")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {localized(language, "This is the photo used for the OpenAI visual estimate. It is not an analysis overlay.", "Ito ang larawang ginamit sa OpenAI visual estimate. Hindi ito analysis overlay.")}
              </p>
              {referenceImageUrl ? (
                <div className="mt-3 overflow-hidden rounded-xl border border-border bg-muted/30">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={referenceImageUrl} alt={localized(language, "Original front-facing scan photo", "Orihinal na front-facing scan photo")} loading="lazy" className="mx-auto max-h-[480px] w-full object-contain" />
                </div>
              ) : (
                <p role="status" className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                  {localized(language, "The reference photo is unavailable for this report.", "Hindi available ang reference photo para sa report na ito.")}
                </p>
              )}
            </Card>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {skinMetrics.map((metric) => (
              <Card key={metric.type} className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium capitalize">{metric.type.replaceAll("_", " ")}</span>
                  <span className="text-sm font-semibold tabular-nums">{Math.round(metric.ui_score)} / 100</span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-label={`${metric.type} skin score`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(metric.ui_score)}>
                  <div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.max(0, Math.min(100, metric.ui_score))}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{localized(language, `Raw score: ${metric.raw_score.toFixed(1)}. This is a visual estimate, not a medical measurement.`, `Raw score: ${metric.raw_score.toFixed(1)}. Visual estimate ito, hindi medical measurement.`)}</p>
                {scoringResult?.provider === "openai" && metric.type === "skin_type" && <p className="mt-1 text-xs text-muted-foreground">{localized(language, "For skin type, this score reflects confidence in visible cues, not skin health.", "Para sa skin type, antas ito ng kumpiyansa sa nakikitang palatandaan, hindi score ng kalusugan ng balat.")}</p>}
                {metric.mask_urls.length > 0 && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {metric.mask_urls.slice(0, 2).map((maskUrl, index) => (
                      <a key={maskUrl} href={maskUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-border" aria-label={`${metric.type} visual analysis ${index + 1}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={maskUrl} alt={`${metric.type} skin analysis overlay`} loading="lazy" className="aspect-square w-full object-cover" />
                      </a>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      <section id="katangian" className="scroll-mt-6">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold">{localized(language, "Visible characteristics", "Mga nakikitang feature")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{localized(language, "Select each card to see its confidence level.", "I-tap ang bawat card para makita ang confidence level.")}</p>
          </div>
          <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{characteristics.length} {localized(language, "characteristics", "feature")}</span>
        </div>
        {characteristics.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {characteristics.map((item) => {
              const confidencePercent = Math.round(Math.min(1, Math.max(0, item.confidence ?? 0)) * 100);
              return (
              <details key={item.name} className="group rounded-2xl border border-border bg-card p-4 shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 truncate font-medium">{characteristicLabel(item.name, language)}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <SeverityBadge severity={item.severity} language={language} />
                    <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
                  </span>
                </summary>
                <div className="mt-4 border-t border-border pt-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{localized(language, "Confidence level", "Confidence level")}</span>
                    <span>{confidencePercent}%</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted" role="meter" aria-label={localized(language, `Confidence level for ${characteristicLabel(item.name, "en")}`, `Antas ng katiyakan para sa ${characteristicLabel(item.name, "fil")}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={confidencePercent}>
                    <div className="h-full rounded-full bg-primary/70" style={{ width: `${confidencePercent}%` }} />
                  </div>
                  {item.visual_observation && <p className="mt-3 text-sm leading-relaxed text-foreground">{item.visual_observation}</p>}
                  {item.evidence_angles?.length ? <p className="mt-2 text-xs text-muted-foreground">{localized(language, "Seen in: ", "Nakita sa: ")}{item.evidence_angles.join(", ")}</p> : null}
                  {item.not_confirmable_from_images && <p className="mt-2 text-xs text-muted-foreground"><span className="font-medium">{localized(language, "Image limits: ", "Limit ng image: ")}</span>{item.not_confirmable_from_images}</p>}
                  <p className="mt-2 text-xs text-muted-foreground">{localized(language, "This level is an AI estimate, not a measure of medical certainty.", "Estimate lang ito ng AI, hindi medical na sukatan.")}</p>
                </div>
              </details>
              );
            })}
          </div>
        ) : (
          <Card className="text-sm text-muted-foreground">{localized(language, "No characteristics were recorded in this report.", "Walang na-record na feature sa report na ito.")}</Card>
        )}
      </section>

      {areas.length > 0 && (
        <section id="obserbasyon" className="scroll-mt-6">
          <h2 className="mb-3 font-display text-xl font-semibold">{localized(language, "Observations by area", "Mga observation per area")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {areas.map((area, index) => (
              <details key={`${area.area}-${index}`} className="group rounded-2xl border border-border bg-card p-4 shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium capitalize focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-details-marker]:hidden">
                  <span>{area.area}</span>
                  <span className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
                    {area.observations.length} {localized(language, "observations", "observation")}
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </span>
                </summary>
                <ul className="mt-3 space-y-2 border-t border-border pt-3 text-sm text-muted-foreground">
                  {area.observations.map((observation, observationIndex) => (
                    <li key={observationIndex} className="flex gap-2">
                      <span className="text-primary" aria-hidden="true">•</span>
                      <span>{observation}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>
      )}

      {recommendations.length > 0 && (
        <section id="sangkap" className="scroll-mt-6">
          <h2 className="mb-3 font-display text-xl font-semibold">{localized(language, "Suggested ingredients", "Mga suggested na sangkap")}</h2>
          <div className="space-y-2">
            {recommendations.map((recommendation, index) => (
              <details key={`${recommendation.ingredient}-${index}`} className="group rounded-2xl border border-border bg-card px-4 py-3 shadow-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-center gap-3">
                    <IngredientArt
                      slug={ingredientSlug(recommendation.ingredient)}
                      name={recommendation.ingredient}
                      imageUrl={ingredientArt[ingredientSlug(recommendation.ingredient)]}
                    />
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate font-semibold capitalize">{recommendation.ingredient}</span>
                      {recommendation.for && (
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          {characteristicLabel(recommendation.for, language)}
                        </span>
                      )}
                    </span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-muted-foreground">{recommendation.why}</p>
                {recommendation.usage && <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{localized(language, "How to use: ", "Paano gamitin: ")}</span>{recommendation.usage}</p>}
                {recommendation.safety && <p className="mt-2 text-sm leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{localized(language, "Safety: ", "Safety: ")}</span>{recommendation.safety}</p>}
                <ProductFinder ingredient={recommendation.ingredient} />
              </details>
            ))}
          </div>
          {Object.keys(ingredientArt).length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {localized(language, "Images are illustrative, not a specific product.", "Halimbawa lang ang mga larawan, hindi partikular na produkto.")}
            </p>
          )}
        </section>
      )}

      <Card className="border-border bg-muted/50 p-4 text-sm leading-relaxed text-muted-foreground">
        {data.disclaimer || localized(language, "These are visual estimates only, not a medical diagnosis. Consult a dermatologist about persistent or severe concerns.", "Estimate lang ito ng AI base sa nakita sa larawan, hindi medical na diagnosis. Pumunta sa dermatologist kung tuloy-tuloy o malala ang problema.")}
      </Card>
    </div>
  );
}
