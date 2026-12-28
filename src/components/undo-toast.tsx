"use client";

import { Undo2 } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

/** Mababang toast: sinabi kung ano ang nawala, at may paraan pang bawiin. */
export function UndoToast({ title, onUndo }: { title: string; onUndo: () => void }) {
  const { language } = useLanguage();

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-sm items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-xl"
    >
      <span className="min-w-0 flex-1 truncate">
        {localized(language, `Deleted “${title}”`, `Binura ang “${title}”`)}
      </span>
      <button
        type="button"
        onClick={onUndo}
        className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
        {localized(language, "Undo", "I-undo")}
      </button>
    </div>
  );
}
