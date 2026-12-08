import type { SupabaseClient } from "@supabase/supabase-js";
import { chatPurchaseCutoff } from "@/lib/chat-limit";

/**
 * Sum ng credits mula sa approved orders sa nakaraang 30 araw.
 *
 * `orders` ang pinagkukuhanan, hindi `profiles.scan_credits`, dahil admin lang
 * ang makakasulat sa orders (approve_order). Hindi ito naaapektuhan ng
 * column-level grant issue sa profiles.
 */
export async function purchasedCredits(
  supabase: SupabaseClient,
  now = new Date(),
): Promise<number> {
  const { data, error } = await supabase
    .from("orders")
    .select("credits")
    .eq("status", "approved")
    .gte("created_at", chatPurchaseCutoff(now));

  if (error) {
    // Base limit lang ang ibibigay — mas mabuting mabawasan ang bonus kaysa
    // humarang sa pag-chat dahil sa lookup na ito.
    console.error("purchase lookup error:", error);
    return 0;
  }

  return (data ?? []).reduce(
    (sum: number, order: { credits: number | null }) => sum + (order.credits ?? 0),
    0,
  );
}
