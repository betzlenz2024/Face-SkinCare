"use client";

import { useState, useTransition } from "react";
import { Check, Moon, Sun } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { routineStepKey, routineStepLabel, type RoutineLogRow, type RoutinePeriod } from "@/lib/routine";
import type { RoutineStep } from "@/lib/types";

export type RoutineToggle = (input: { period: RoutinePeriod; stepKey: string; completed: boolean; logDate: string }) => Promise<void>;

function todayKeys(logs: RoutineLogRow[], today: string) {
  return new Set(logs.filter((log) => log.log_date === today).map((log) => log.step_key));
}

export function RoutineTabs({ morning, evening, logs, today, onToggle }: { morning: RoutineStep[]; evening: RoutineStep[]; logs: RoutineLogRow[]; today: string; onToggle: RoutineToggle }) {
  const { language } = useLanguage();
  const [active, setActive] = useState<RoutinePeriod>("morning");
  const [done, setDone] = useState<Set<string>>(() => todayKeys(logs, today));
  const [syncedLogs, setSyncedLogs] = useState(logs);
  const [, startTransition] = useTransition();

  // Bagong data mula sa server pagkatapos ng revalidate — i-reset ang
  // optimistic set para sumunod sa totoong pinagmulan ng katotohanan.
  if (syncedLogs !== logs) {
    setSyncedLogs(logs);
    setDone(todayKeys(logs, today));
  }

  const steps = active === "morning" ? morning : evening;
  const doneInPeriod = steps.filter((_, index) => done.has(routineStepKey(active, index))).length;

  function toggle(key: string, period: RoutinePeriod) {
    const next = !done.has(key);

    setDone((previous) => {
      const updated = new Set(previous);
      if (next) updated.add(key);
      else updated.delete(key);
      return updated;
    });

    startTransition(async () => {
      try {
        await onToggle({ period, stepKey: key, completed: next, logDate: today });
      } catch {
        setDone((previous) => {
          const reverted = new Set(previous);
          if (next) reverted.delete(key);
          else reverted.add(key);
          return reverted;
        });
      }
    });
  }

  return (
    <div>
      <div className="inline-flex rounded-full border border-border bg-muted/70 p-1" role="group" aria-label={localized(language, "Choose routine time", "Pumili ng part ng routine")}>
        <button type="button" aria-pressed={active === "morning"} onClick={() => setActive("morning")} className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${active === "morning" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          <Sun className="h-4 w-4" /> {localized(language, "Morning", "Umaga")}
        </button>
        <button type="button" aria-pressed={active === "evening"} onClick={() => setActive("evening")} className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${active === "evening" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          <Moon className="h-4 w-4" /> {localized(language, "Evening", "Gabi")}
        </button>
      </div>

      {steps.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">
          {localized(language, `${doneInPeriod} of ${steps.length} steps completed today.`, `${doneInPeriod} sa ${steps.length} na hakbang ang natapos ngayon.`)}
        </p>
      )}

      <ol className="mt-3 space-y-2" aria-live="polite">
        {steps.length ? steps.map((step, index) => {
          const key = routineStepKey(active, index);
          const isDone = done.has(key);

          return (
            <li key={key}>
              <button type="button" role="checkbox" aria-checked={isDone} onClick={() => toggle(key, active)} className="flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left text-sm leading-relaxed transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                <span aria-hidden="true" className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs font-semibold transition-colors ${isDone ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-primary"}`}>
                  {isDone ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span className={isDone ? "text-muted-foreground line-through" : undefined}>{routineStepLabel(step)}</span>
              </button>
            </li>
          );
        }) : (
          <li className="text-sm text-muted-foreground">{localized(language, "No routine steps have been suggested for this time yet.", "Wala pang suggested na step para sa part na ito.")}</li>
        )}
      </ol>
    </div>
  );
}
