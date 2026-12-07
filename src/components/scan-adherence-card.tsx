"use client";

import { Card } from "@/components/ui/card";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { characteristicLabel } from "@/lib/skin-terms";
import {
  HIGH_ADHERENCE,
  MIN_PER_GROUP,
  MIN_SCANS,
  scanAdherenceState,
  type Group,
} from "@/lib/scan-adherence";
import type { SkinReportData } from "@/lib/types";

type ReportLike = { id: string; created_at: string; data: SkinReportData };

function severityWord(mean: number, language: "en" | "fil") {
  if (mean < 0.5) return localized(language, "almost none", "halos wala");
  if (mean < 1.5) return localized(language, "mild", "banayad");
  if (mean < 2.5) return localized(language, "moderate", "katamtaman");
  return localized(language, "noticeable", "kapansin-pansin");
}

function GroupBar({ group, label, language }: { group: Group; label: string; language: "en" | "fil" }) {
  const width = Math.max(4, Math.round((group.mean / 3) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">
          {group.mean.toFixed(1)}
          <span className="ml-1 text-xs font-normal text-muted-foreground">/ 3 · {severityWord(group.mean, language)}</span>
        </span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary/70" style={{ width: `${width}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {localized(language, `${group.count} scans`, `${group.count} scan`)}
      </p>
    </div>
  );
}

export function ScanAdherenceCard({
  reports,
  logs,
  expectedSteps,
}: {
  reports: ReportLike[];
  logs: { log_date: string; step_key: string }[];
  expectedSteps: number;
}) {
  const { language } = useLanguage();
  const state = scanAdherenceState(reports, logs, expectedSteps);
  const threshold = Math.round(HIGH_ADHERENCE * 100);

  return (
    <Card>
      <h2 className="font-display text-xl font-semibold">
        {localized(language, "Does adherence show up on your skin?", "May kinalaman ba ang pagsunod sa balat?")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {localized(
          language,
          "Compares the severity estimates from your scans against how much of your routine you completed in the week before each scan.",
          "Inihahambing ang tindi ng pagtataya sa mga scan mo laban sa natapos mong rutin sa linggo bago ang bawat scan.",
        )}
      </p>

      {state.status === "not-enough-scans" && (
        <div className="mt-4">
          <p className="text-sm">
            {localized(
              language,
              `${state.have} of ${state.needed} scans have enough data.`,
              `${state.have} sa ${state.needed} scan ang may sapat na datos.`,
            )}
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary/70"
              style={{ width: `${Math.min(100, Math.round((state.have / state.needed) * 100))}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {localized(
              language,
              "Keep scanning and checking in. This needs at least 4 scans taken after you started your routine.",
              "Magpatuloy sa pag-scan at pag-check-in. Kailangan ng hindi bababa sa 4 na scan pagkatapos mong magsimula ng rutin.",
            )}
          </p>
        </div>
      )}

      {state.status === "no-common-characteristics" && (
        <p className="mt-4 text-sm text-muted-foreground">
          {localized(
            language,
            "Your scans do not share any characteristic yet, so there is nothing to compare. Try scanning in similar lighting and framing.",
            "Wala pang katangiang pareho sa mga scan mo, kaya walang maihahambing. Subukang mag-scan sa magkatulad na ilaw at anggulo.",
          )}
        </p>
      )}

      {state.status === "no-variation" && (
        <p className="mt-4 text-sm text-muted-foreground">
          {localized(
            language,
            `Your adherence has not varied enough yet — ${state.high} scan(s) at ${threshold}% or higher and ${state.low} below. Both groups need at least ${MIN_PER_GROUP}.`,
            `Hindi pa sapat ang pagkakaiba ng pagsunod mo — ${state.high} scan sa ${threshold}% pataas at ${state.low} pababa. Kailangan ng hindi bababa sa ${MIN_PER_GROUP} sa bawat grupo.`,
          )}
        </p>
      )}

      {state.status === "ready" && (
        <div className="mt-4 space-y-4">
          <GroupBar
            group={state.high}
            label={localized(language, `Adherence ${threshold}% or higher`, `Pagsunod ${threshold}% pataas`)}
            language={language}
          />
          <GroupBar
            group={state.low}
            label={localized(language, `Adherence below ${threshold}%`, `Pagsunod mas mababa sa ${threshold}%`)}
            language={language}
          />

          <p className="text-sm">
            {Math.abs(state.delta) < 0.2
              ? localized(
                  language,
                  "The two groups look about the same. No clear pattern yet.",
                  "Halos pareho ang dalawang grupo. Wala pang malinaw na pattern.",
                )
              : state.delta > 0
                ? localized(
                    language,
                    `Scans taken after low-adherence weeks show a higher severity estimate by ${state.delta.toFixed(1)} points.`,
                    `Mas mataas ng ${state.delta.toFixed(1)} puntos ang tindi ng pagtataya sa mga scan pagkatapos ng linggong mababa ang pagsunod.`,
                  )
                : localized(
                    language,
                    `Scans taken after high-adherence weeks show a higher severity estimate by ${Math.abs(state.delta).toFixed(1)} points.`,
                    `Mas mataas ng ${Math.abs(state.delta).toFixed(1)} puntos ang tindi ng pagtataya sa mga scan pagkatapos ng linggong mataas ang pagsunod.`,
                  )}
          </p>

          <p className="text-xs text-muted-foreground">
            {localized(language, "Compared characteristics: ", "Pinaghambing na katangian: ")}
            {state.comparable.map((name) => characteristicLabel(name, language)).join(", ")}
          </p>
        </div>
      )}

      <p className="mt-4 rounded-xl bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        {localized(
          language,
          `This is a correlation, not proof of cause. Many things affect skin — sleep, weather, hormones, stress, and even the lighting when the photo was taken. With ${MIN_SCANS} or more scans this is still a small sample.`,
          `Kaugnayan lang ito, hindi patunay ng sanhi. Maraming bagay ang nakakaapekto sa balat — tulog, panahon, hormones, stress, at maging ang ilaw noong kinunan ang larawan. Kahit may ${MIN_SCANS} o higit pang scan, maliit pa rin ang sample.`,
        )}
      </p>
    </Card>
  );
}
