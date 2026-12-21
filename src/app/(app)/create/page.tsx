import { createClient } from "@/lib/supabase/server";
import { readCreditSummary } from "@/lib/credits";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { ImageStudio, type HistoryItem } from "@/components/image-studio";

export default async function CreatePage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [summary, rate, assets] = await Promise.all([
    readCreditSummary(supabase),
    supabase
      .from("model_rates")
      .select("image_usd_max, usd_to_php, buffer_ratio, php_per_credit_micros")
      .eq("kind", "image")
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("assets")
      .select("id, object_path, created_at")
      .eq("owner_user_id", user!.id)
      .eq("kind", "generated_image")
      .order("created_at", { ascending: false })
      .limit(6),
  ]);

  const r = rate.data;
  const costCredits =
    r && r.image_usd_max
      ? Math.max(
          1,
          Math.ceil(
            (Number(r.image_usd_max) * Number(r.usd_to_php) * 1_000_000 * (1 + Number(r.buffer_ratio))) /
              Number(r.php_per_credit_micros),
          ),
        )
      : null;

  const history: HistoryItem[] = [];
  for (const asset of assets.data ?? []) {
    const { data: signed } = await supabase.storage
      .from("generated-images")
      .createSignedUrl(asset.object_path as string, 3600);
    if (signed?.signedUrl) {
      history.push({ id: asset.id as string, url: signed.signedUrl, createdAt: asset.created_at as string });
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">
          {localized(language, "Create an image", "Gumawa ng larawan")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(
            language,
            "Describe what you need — a diagram, a poster, a study visual.",
            "Ilarawan ang kailangan mo — diagram, poster, o visual para sa pag-aaral.",
          )}
        </p>
      </div>

      <ImageStudio
        initialCredits={summary?.available ?? 0}
        costCredits={costCredits}
        history={history}
      />
    </div>
  );
}
