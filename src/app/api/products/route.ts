import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { braveConfigured, braveSearch, type SearchResult } from "@/lib/brave-search";
import { getLanguage } from "@/lib/language-server";

export const maxDuration = 20;

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 200;
/** Isang query kada sangkap kada 6 oras — hindi kada tap ng user. */
const cache = new Map<string, { at: number; results: SearchResult[] }>();

/** Galing sa model ang sangkap — linisin bago gawing search query. */
function cleanIngredient(value: string | null): string {
  return (value ?? "")
    .replace(/[^\p{L}\p{N}\s%+-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const language = await getLanguage();
  const english = language === "en";

  if (!user) {
    return NextResponse.json({ error: english ? "Not authorized." : "Hindi awtorisado." }, { status: 401 });
  }

  if (!braveConfigured()) {
    return NextResponse.json({ configured: false, results: [] });
  }

  const ingredient = cleanIngredient(new URL(request.url).searchParams.get("ingredient"));
  if (!ingredient) {
    return NextResponse.json(
      { error: english ? "An ingredient is required." : "Kailangan ng sangkap." },
      { status: 400 },
    );
  }

  const key = ingredient.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    return NextResponse.json({ configured: true, results: hit.results });
  }

  try {
    const results = await braveSearch(`${ingredient} skincare product Philippines buy`);
    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(key, { at: Date.now(), results });
    return NextResponse.json({ configured: true, results });
  } catch (error) {
    console.error("product search error:", error);
    return NextResponse.json(
      {
        configured: true,
        results: [],
        error: english ? "Search is unavailable right now." : "Hindi available ang search ngayon.",
      },
      { status: 502 },
    );
  }
}
