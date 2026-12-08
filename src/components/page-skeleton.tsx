import { Loader2 } from "lucide-react";

/** Ipinapakita agad habang naglo-load ang susunod na pahina. */
export function PageSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="animate-pulse space-y-4">
      <span className="sr-only">Loading…</span>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>Loading…</span>
      </div>
      <div className="h-8 w-48 rounded-lg bg-muted" />
      <div className="h-4 w-72 max-w-full rounded bg-muted" />
      <div className="h-40 rounded-2xl bg-muted" />
      <div className="h-40 rounded-2xl bg-muted" />
    </div>
  );
}
