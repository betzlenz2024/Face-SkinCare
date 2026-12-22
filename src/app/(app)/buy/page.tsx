import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readCreditSummary } from "@/lib/credits";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { loadEntitlement } from "@/lib/plans";
import { catalogDrift, readPlanCatalog } from "@/lib/plan-catalog";
import { GcashCheckout, type OrderRow, type Plan } from "@/components/gcash-checkout";

export default async function BuyPage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const admin = createAdminClient();
  const [summary, catalog, entitlement, orderRows, adminCheck] = await Promise.all([
    readCreditSummary(supabase),
    // Parehong source ng homepage — hindi na pwedeng magkaiba ang presyo.
    readPlanCatalog(),
    loadEntitlement(admin, user!.id),
    supabase
      .from("payment_orders")
      .select("id, amount_php_centavos, status, created_at, plan_version_id")
      .eq("user_id", user!.id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.rpc("is_admin"),
  ]);

  const plans: Plan[] = catalog.plans
    .filter((plan) => plan.code !== "trial")
    .map((plan) => ({
      code: plan.code,
      priceCentavos: plan.priceCentavos,
      credits: plan.credits,
      days: plan.ttlDays,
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

      <GcashCheckout
        plans={plans}
        orders={orders}
        current={{
          code: entitlement.planCode,
          credits: entitlement.creditsTotal,
          priceCentavos: entitlement.pricePhpCentavos,
          expiresAt: entitlement.expiresAt,
          isTrial: entitlement.isTrial,
        }}
        catalogSource={catalog.source}
        drift={catalogDrift(catalog.plans).map((plan) => plan.code)}
        isAdmin={adminCheck.data === true}
      />
    </div>
  );
}
