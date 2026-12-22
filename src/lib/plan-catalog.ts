import { createAdminClient } from "@/lib/supabase/admin";

export type CatalogPlan = {
  code: string;
  priceCentavos: number;
  credits: number;
  ttlDays: number;
};

/**
 * Kapag hindi mabasa ang database (hal. wala pang migration), ito ang
 * ipinapakita. Dapat tugma sa pinakabagong plan_versions — may test na
 * nagpapatunay nito, kasi ang presyo sa code na hindi naka-migrate ay
 * nagpapakita ng presyong hindi naman sisingilin.
 */
export const FALLBACK_PLANS: CatalogPlan[] = [
  { code: "trial", priceCentavos: 0, credits: 30, ttlDays: 7 },
  { code: "basic", priceCentavos: 4_900, credits: 150, ttlDays: 30 },
  { code: "plus", priceCentavos: 9_900, credits: 300, ttlDays: 30 },
  { code: "pro", priceCentavos: 39_900, credits: 1_200, ttlDays: 30 },
];

export type CatalogSource = "db" | "fallback";

export type PlanCatalog = {
  plans: CatalogPlan[];
  /** Saan galing ang presyo — mahalaga ito bago magbayad. */
  source: CatalogSource;
};

const ORDER = ["trial", "basic", "plus", "pro"];

/** Pinakabagong version kada plan code — isang source lang ang presyo. */
export async function readPlanCatalog(): Promise<PlanCatalog> {
  const admin = createAdminClient();
  if (!admin) return { plans: FALLBACK_PLANS, source: "fallback" };

  const { data, error } = await admin
    .from("plan_versions")
    .select("plan_code, version, price_php_centavos, credits, ttl_days")
    .order("version", { ascending: false });

  if (error || !data?.length) {
    if (error) console.error("plan catalog error:", error);
    return { plans: FALLBACK_PLANS, source: "fallback" };
  }

  const latest = new Map<string, CatalogPlan>();
  for (const row of data as {
    plan_code: string;
    price_php_centavos: number;
    credits: number;
    ttl_days: number;
  }[]) {
    if (latest.has(row.plan_code)) continue;
    latest.set(row.plan_code, {
      code: row.plan_code,
      priceCentavos: row.price_php_centavos,
      credits: row.credits,
      ttlDays: row.ttl_days,
    });
  }

  const plans = ORDER.map((code) => latest.get(code)).filter((p): p is CatalogPlan => Boolean(p));
  return plans.length ? { plans, source: "db" } : { plans: FALLBACK_PLANS, source: "fallback" };
}

export async function loadPlanCatalog(): Promise<CatalogPlan[]> {
  return (await readPlanCatalog()).plans;
}

/**
 * Ang mga plan na ang presyo o credits sa database ay iba sa code. Kung may
 * laman ito, may migration na hindi pa naka-run — at ang presyong nakikita sa
 * homepage ay hindi ang sisingilin ng `/api/orders`.
 */
export function catalogDrift(plans: CatalogPlan[]): CatalogPlan[] {
  return plans.filter((plan) => {
    const fallback = FALLBACK_PLANS.find((entry) => entry.code === plan.code);
    if (!fallback) return false;
    return fallback.priceCentavos !== plan.priceCentavos || fallback.credits !== plan.credits;
  });
}
