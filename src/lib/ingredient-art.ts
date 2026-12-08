import type { SupabaseClient } from "@supabase/supabase-js";
import { ingredientSlug } from "@/lib/ingredient-slug";

export const INGREDIENT_ART_BUCKET = "ingredient-art";

/**
 * Slug → public URL. Walang laman kung wala pang na-generate na larawan, o kung
 * hindi pa na-run ang migration 0017 — hindi ito dapat makasira ng page.
 */
export async function loadIngredientArt(
  supabase: SupabaseClient,
  names: string[],
): Promise<Record<string, string>> {
  const slugs = Array.from(new Set(names.map(ingredientSlug).filter(Boolean)));
  if (!slugs.length) return {};

  const { data } = await supabase
    .from("ingredient_media")
    .select("slug, image_path")
    .in("slug", slugs);

  const urls: Record<string, string> = {};
  for (const row of (data ?? []) as Array<{ slug: string; image_path: string | null }>) {
    if (!row.image_path) continue;
    urls[row.slug] = supabase.storage.from(INGREDIENT_ART_BUCKET).getPublicUrl(row.image_path).data.publicUrl;
  }
  return urls;
}
