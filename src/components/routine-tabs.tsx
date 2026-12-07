"use client";

import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

export function RoutineTabs({ morning, evening }: { morning: string[]; evening: string[] }) {
  const { language } = useLanguage();
  const [active, setActive] = useState<"morning" | "evening">("morning");
  const steps = active === "morning" ? morning : evening;

  return (
    <div>
      <div className="inline-flex rounded-full border border-border bg-muted/70 p-1" role="group" aria-label={localized(language, "Choose routine time", "Pumili ng bahagi ng rutin")}>
        <button type="button" aria-pressed={active === "morning"} onClick={() => setActive("morning")} className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${active === "morning" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          <Sun className="h-4 w-4" /> {localized(language, "Morning", "Umaga")}
        </button>
        <button type="button" aria-pressed={active === "evening"} onClick={() => setActive("evening")} className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${active === "evening" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          <Moon className="h-4 w-4" /> {localized(language, "Evening", "Gabi")}
        </button>
      </div>
      <ol className="mt-5 space-y-3" aria-live="polite">
        {steps.length ? steps.map((step, index) => (
          <li key={`${active}-${index}`} className="flex items-start gap-3 text-sm leading-relaxed">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{index + 1}</span>
            <span className="pt-1">{step}</span>
          </li>
        )) : (
          <li className="text-sm text-muted-foreground">{localized(language, "No routine steps have been suggested for this time yet.", "Wala pang mungkahing hakbang para sa bahaging ito.")}</li>
        )}
      </ol>
    </div>
  );
}
