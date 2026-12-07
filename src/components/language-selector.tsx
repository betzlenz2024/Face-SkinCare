"use client";

import { Languages } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { useStandalone } from "@/lib/use-standalone";

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage } = useLanguage();
  const standalone = useStandalone();

  // Sa labas ng naka-install na app, wala pang napiling wika ang user at
  // nakakagulo lang ang picker — English ang simula, at sa app na lang siya
  // makakapili.
  if (!standalone) return null;

  return (
    <label className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground shadow-sm">
      <Languages className="h-4 w-4 text-primary" aria-hidden="true" />
      <span className={compact ? "sr-only" : ""}>{language === "en" ? "Language" : "Wika"}</span>
      <select
        aria-label={language === "en" ? "Choose language" : "Pumili ng wika"}
        className="bg-transparent font-medium outline-none"
        value={language}
        onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "fil")}
      >
        <option value="en">English</option>
        <option value="fil">Filipino</option>
      </select>
    </label>
  );
}
