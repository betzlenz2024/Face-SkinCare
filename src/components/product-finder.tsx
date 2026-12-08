"use client";

import { useState } from "react";
import { ExternalLink, Loader2, Search } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

interface ProductResult {
  title: string;
  url: string;
  description: string;
}

type FinderState = "idle" | "loading" | "done" | "unconfigured" | "error";

/**
 * Hinahanap ng AI ang produkto — hindi tayo nag-e-entry ng catalog.
 * On-demand lang para walang dagdag na gastos o latency sa bawat scan.
 */
export function ProductFinder({ ingredient }: { ingredient: string }) {
  const { language } = useLanguage();
  const [state, setState] = useState<FinderState>("idle");
  const [results, setResults] = useState<ProductResult[]>([]);

  async function find() {
    setState("loading");
    try {
      const response = await fetch(`/api/products?ingredient=${encodeURIComponent(ingredient)}`);
      const json = (await response.json()) as { configured?: boolean; results?: ProductResult[] };
      if (json?.configured === false) {
        setState("unconfigured");
        return;
      }
      if (!response.ok) {
        setState("error");
        return;
      }
      setResults(Array.isArray(json?.results) ? json.results.slice(0, 4) : []);
      setState("done");
    } catch {
      setState("error");
    }
  }

  if (state === "unconfigured") return null;

  return (
    <div className="mt-3 border-t border-border pt-3">
      {state === "idle" && (
        <button
          type="button"
          onClick={find}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          {localized(language, "Find products with this ingredient", "Maghanap ng produktong may ganitong sangkap")}
        </button>
      )}

      {state === "loading" && (
        <p className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {localized(language, "Searching…", "Naghahanap…")}
        </p>
      )}

      {state === "error" && (
        <p className="text-xs text-muted-foreground">
          {localized(language, "Search is unavailable right now. Try again later.", "Hindi available ang search ngayon. Subukan ulit mamaya.")}
        </p>
      )}

      {state === "done" &&
        (results.length ? (
          <div>
            <ul className="space-y-2">
              {results.map((result) => (
                <li key={result.url}>
                  <a
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-start gap-1.5 text-xs font-medium text-primary hover:underline"
                  >
                    <span>{result.title || result.url}</span>
                    <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                  {result.description && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{result.description}</p>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              {localized(language, "Search results, not endorsements. Check the label yourself.", "Resulta ng search, hindi rekomendasyon. Ikaw pa rin ang mag-check ng label.")}
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {localized(language, "No products found. Try again later.", "Walang nahanap na produkto. Subukan ulit mamaya.")}
          </p>
        ))}
    </div>
  );
}
