const BRAVE_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";
const MAX_RESULTS = 5;
const TIMEOUT_MS = 8000;

export interface SearchResult {
  title: string;
  url: string;
  description: string;
}

export function braveConfigured(): boolean {
  return Boolean(process.env.BRAVE_API_KEY);
}

function clean(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * Web search para sa product questions. Ang resulta ay hindi pinagkakatiwalaan —
 * title/url/description lang ang ibinabalik, hindi ang buong page, para hindi
 * mapasok ang prompt injection mula sa laman ng site.
 */
export async function braveSearch(query: string): Promise<SearchResult[]> {
  const key = process.env.BRAVE_API_KEY;
  if (!key) throw new Error("BRAVE_API_KEY is not configured");

  const url = new URL(BRAVE_ENDPOINT);
  url.searchParams.set("q", query.slice(0, 200));
  url.searchParams.set("count", String(MAX_RESULTS));
  url.searchParams.set("country", "ph");
  url.searchParams.set("search_lang", "en");
  url.searchParams.set("safesearch", "moderate");

  const res = await fetch(url, {
    headers: { Accept: "application/json", "X-Subscription-Token": key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!res.ok) throw new Error(`Brave search failed: ${res.status}`);

  const json = (await res.json()) as { web?: { results?: unknown[] } };
  const items = Array.isArray(json.web?.results) ? json.web.results : [];

  // Ang URL ay galing sa labas — tanggapin lang ang http(s), kundi
  // makakalusot ang javascript: sa href.
  const safeUrl = (value: unknown): string | null => {
    try {
      const url = new URL(clean(value, 300));
      return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
    } catch {
      return null;
    }
  };

  return items
    .map((raw): SearchResult | null => {
      const item = raw as { title?: unknown; url?: unknown; description?: unknown };
      const url = safeUrl(item.url);
      if (!url) return null;
      return {
        title: clean(item.title, 160),
        url,
        description: clean(item.description, 400),
      };
    })
    .filter((result): result is SearchResult => result !== null)
    .slice(0, MAX_RESULTS);
}
