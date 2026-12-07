"use client";

import Link from "next/link";
import { ArrowRight, Sprout } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { computeStreak, countActiveDays } from "@/lib/routine";

export function RoutineStreakCard({ logDates, totalSteps, today }: { logDates: string[]; totalSteps: number; today: string }) {
  const { language } = useLanguage();
  const doneToday = Math.min(logDates.filter((date) => date === today).length, totalSteps);
  const streak = computeStreak(logDates, today);
  const activeDays = countActiveDays(logDates, today, 14);
  const progress = totalSteps ? Math.round((doneToday / totalSteps) * 100) : 0;

  return (
    <Card className="bg-secondary/10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Sprout className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs text-muted-foreground">{localized(language, "Today's care", "Alaga ngayong araw")}</p>
            <p className="font-display text-lg font-semibold">
              {localized(language, `${doneToday} of ${totalSteps} steps`, `${doneToday} sa ${totalSteps} na hakbang`)}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {streak > 0
                ? localized(language, `${streak}-day streak · ${activeDays} of 14 days`, `${streak} araw nang sunod-sunod · ${activeDays} sa 14 na araw`)
                : localized(language, "Start your first check-in today.", "Simulan ang unang check-in ngayon.")}
            </p>
          </div>
        </div>

        <Link href="/routine" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          {localized(language, "Open routine", "Buksan ang rutin")} <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-border" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={localized(language, "Steps completed today", "Mga hakbang na natapos ngayon")}>
        <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${progress}%` }} />
      </div>
    </Card>
  );
}
