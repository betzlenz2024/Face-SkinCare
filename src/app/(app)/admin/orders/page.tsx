import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { GcashReview, type ReviewRow } from "@/components/admin/gcash-review";

type OrderRow = {
  id: string;
  user_id: string;
  plan_version_id: string;
  amount_php_centavos: number;
  status: string;
  created_at: string;
};

export default async function AdminOrdersPage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) redirect("/assistant");

  const { data: orders, error } = await supabase
    .from("payment_orders")
    .select("id, user_id, plan_version_id, amount_php_centavos, status, created_at")
    .in("status", ["pending_review", "created"])
    .order("created_at", { ascending: true });

  const rows = (orders ?? []) as OrderRow[];
  const orderIds = rows.map((row) => row.id);
  const planIds = [...new Set(rows.map((row) => row.plan_version_id))];
  const userIds = [...new Set(rows.map((row) => row.user_id))];

  const [plans, profiles, evidence] = await Promise.all([
    planIds.length
      ? supabase.from("plan_versions").select("id, plan_code, credits").in("id", planIds)
      : Promise.resolve({ data: [] }),
    userIds.length
      ? supabase.from("profiles").select("id, username").in("id", userIds)
      : Promise.resolve({ data: [] }),
    orderIds.length
      ? supabase
          .from("gcash_evidence")
          .select("order_id, normalized_reference, submitted_at")
          .in("order_id", orderIds)
          .order("submitted_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const planMap = new Map(
    (plans.data ?? []).map((p) => [p.id as string, p as { plan_code: string; credits: number }]),
  );
  const nameMap = new Map((profiles.data ?? []).map((p) => [p.id as string, p.username as string]));
  const refMap = new Map<string, string>();
  for (const item of evidence.data ?? []) {
    if (!refMap.has(item.order_id as string)) {
      refMap.set(item.order_id as string, item.normalized_reference as string);
    }
  }

  const reviewRows: ReviewRow[] = rows.map((row) => ({
    id: row.id,
    username: nameMap.get(row.user_id) ?? "—",
    planCode: planMap.get(row.plan_version_id)?.plan_code ?? "—",
    credits: planMap.get(row.plan_version_id)?.credits ?? 0,
    amountCentavos: row.amount_php_centavos,
    status: row.status,
    reference: refMap.get(row.id) ?? null,
    createdAt: row.created_at,
  }));

  // Nasa unahan ang handa nang i-review, nasa dulo ang wala pang proof: ang
  // huli ay hindi pa maaaring i-approve, at madaling mapindot kapag nauna.
  const rank: Record<string, number> = { pending_review: 0, created: 1 };
  reviewRows.sort((a, b) => (rank[a.status] ?? 2) - (rank[b.status] ?? 2));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">
          {localized(language, "GCash payments", "Mga bayad sa GCash")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(
            language,
            "Check the receipt against the reference before approving. Approving adds the credits.",
            "Tingnan ang resibo laban sa reference bago mag-approve. Ang approve ang nagdadagdag ng credits.",
          )}
        </p>
      </div>

      {error && <p className="text-sm text-destructive">{error.message}</p>}

      <GcashReview rows={reviewRows} />
    </div>
  );
}
