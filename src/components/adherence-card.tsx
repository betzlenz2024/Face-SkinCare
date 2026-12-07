"use client";

import { Card } from "@/components/ui/card";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { adherenceSummary, type AdherenceDay } from "@/lib/adherence";

function levelClass(ratio: number) {
  if (ratio >= 0.999) return "bg-primary";
  if (ratio >= 0.5) return "bg-primary/60";
  if (ratio > 0) return "bg-primary/30";
  return "bg-border";
}

export function AdherenceCard({ logs, expectedSteps, today }: { logs: { log_date: string; step_key: string }[]; expectedSteps: number; today: string }) {
  const { language } = useLanguage();
  const summary = adherenceSummary(logs, today, expectedSteps);
  const weekPercent = Math.round(summary.weekRatio * 100);
  const deltaPoints = Math.round((summary.weekRatio - summary.previousWeekRatio) * 100);

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">{localized(language, "Routine adherence", "Pagsunod sa rutin")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(language, "How much of your routine you completed in the last 7 days.", "Gaano karami sa rutin mo ang natapos sa nakalipas na 7 araw.")}
          </p>
        </div>
        <div className="text-right">
          <p className="font-display text-3xl font-semibold text-primary">{weekPercent}%</p>
          <p className="text-xs text-muted-foreground">{localized(language, "this week", "ngayong linggo")}</p>
        </div>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">
        {summary.hasPreviousWeek
          ? localized(
              language,
              `${deltaPoints >= 0 ? "+" : ""}${deltaPoints} points vs last week · check-ins on ${summary.activeDays} of 7 days`,
              `${deltaPoints >= 0 ? "+" : ""}${deltaPoints} puntos kumpara noong nakaraang linggo · may check-in sa ${summary.activeDays} sa 7 araw`,
            )
          : localized(
              language,
              `First week · check-ins on ${summary.activeDays} of 7 days`,
              `Unang linggo · may check-in sa ${summary.activeDays} sa 7 araw`,
            )}
      </p>

      <div className="mt-5 grid max-w-sm grid-cols-7 gap-1.5" role="img" aria-label={localized(language, "Last 28 days of routine check-ins", "Huling 28 araw ng check-in sa rutin")}>
        {summary.days.map((day: AdherenceDay) => (
          <div
            key={day.date}
            title={`${day.date} · ${day.completed}/${expectedSteps}`}
            className={`h-6 rounded-[4px] ${levelClass(day.ratio)}`}
          />
        ))}
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {localized(language, "Each square is one day, oldest first. Darker means more steps completed.", "Bawat kahon ay isang araw, pinakaluma muna. Mas madilim, mas maraming natapos na hakbang.")}
      </p>
    </Card>
  );
}
