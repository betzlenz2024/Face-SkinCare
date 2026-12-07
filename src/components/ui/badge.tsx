import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import type { Severity } from "@/lib/types";
import type { Language } from "@/lib/language";

export function Badge({
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

const severityStyles: Record<Severity, string> = {
  none: "bg-secondary/30 text-primary border-secondary/60",
  mild: "bg-[#eef3ea] text-[#3f6b4f] border-[#d3e2cf]",
  moderate: "bg-[#fbf0e2] text-[#8a5a24] border-[#efdcc2]",
  noticeable: "bg-[#fbe9e6] text-[#a1443b] border-[#f0cfc9]",
};

export function SeverityBadge({ severity, language = "fil" }: { severity: Severity; language?: Language }) {
  const labels: Record<Severity, string> = language === "en"
    ? { none: "None", mild: "Mild", moderate: "Moderate", noticeable: "Noticeable" }
    : { none: "Wala", mild: "Banayad", moderate: "Katamtaman", noticeable: "Kapansin-pansin" };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize",
        severityStyles[severity],
      )}
    >
      {labels[severity]}
    </span>
  );
}
