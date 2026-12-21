import { createClient } from "@/lib/supabase/server";
import { readCreditSummary } from "@/lib/credits";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { GcashCheckout, type Plan, type OrderRow } from "@/components/gcash-checkout";

type PlanRow = {
  plan_code: string;
  version: number;
  price_php_centavos: number;
  credits: number;
  ttl_days: number;
};

export default async function BuyPage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [summary, planRows, orderRows] = await Promise.all([
    readCreditSummary(supabase),
    supabase
      .from("plan_versions")
      .select("plan_code, version, price_php_centavos, credits, ttl_days")
      .neq("plan_code", "trial")
      .order("version", { ascending: false }),
    supabase
      .from("payment_orders")
      .select("id, amount_php_centavos, status, created_at, plan_version_id")
      .eq("user_id", user!.id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const latest = new Map<string, PlanRow>();
  for (const row of (planRows.data ?? []) as PlanRow[]) {
    if (!latest.has(row.plan_code)) latest.set(row.plan_code, row);
  }

  const plans: Plan[] = [...latest.values()]
    .map((row) => ({
      code: row.plan_code,
      priceCentavos: row.price_php_centavos,
      credits: row.credits,
      days: row.ttl_days,
    }))
    .sort((a, b) => a.priceCentavos - b.priceCentavos);

  const orders: OrderRow[] = (orderRows.data ?? []).map((row) => ({
    id: row.id as string,
    amountCentavos: row.amount_php_centavos as number,
    status: row.status as string,
    createdAt: row.created_at as string,
  }));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">
          {localized(language, "Buy credits", "Bumili ng credits")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(
            language,
            "Pay with GCash, upload the receipt, and your credits are added once we verify it.",
            "Magbayad sa GCash, i-upload ang resibo, at madadagdag ang credits pagkatapos ma-verify.",
          )}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          {localized(language, "Credits left", "Natitirang credits")}:{" "}
          <span className="font-medium text-foreground">{summary?.available ?? 0}</span>
        </p>
      </div>

      <GcashCheckout plans={plans} orders={orders} />
    </div>
  );
}
