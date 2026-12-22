import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readGcashReceiver } from "@/lib/gcash";

const PLAN_CODES = new Set(["basic", "plus", "pro"]);

type OrderResult = {
  ok?: boolean;
  order_id?: string;
  amount_php_centavos?: number;
  expires_at?: string;
  status?: string;
  plan_code?: string;
  credits?: number;
  reason?: string;
};

/** Gumagawa ng GCash order. Ang presyo ay galing sa plan_versions, hindi sa browser. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  // Kung walang receiver, walang saysay ang order: hindi alam ng user kung
  // kanino magbabayad. Dati'y lumalabas ito na "GCash" na walang numero.
  const receiver = readGcashReceiver();
  if (!receiver) {
    console.error("gcash receiver missing: set GCASH_NUMBER");
    return NextResponse.json(
      {
        error: "gcash_not_configured",
        message: "Hindi pa naka-set ang GCash number ng receiver. Kontakin ang admin.",
      },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => null)) as { planCode?: unknown } | null;
  const planCode = typeof body?.planCode === "string" ? body.planCode : "";

  if (!PLAN_CODES.has(planCode)) {
    return NextResponse.json({ error: "invalid plan" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("create_gcash_order", { p_plan_code: planCode });

  if (error) {
    console.error("create order error:", error);
    return NextResponse.json({ error: "order failed" }, { status: 500 });
  }

  const order = (data ?? {}) as OrderResult;

  // Ang receiver ay naka-snapshot sa order para pareho ang nakita ng user at
  // nire-review ng admin. Ang lumang default sa platform_settings ay
  // mapapalitan dito ng totoong numero mula sa env.
  if (order.order_id) {
    const admin = createAdminClient();
    if (admin) {
      const { error: snapshotError } = await admin
        .from("payment_orders")
        .update({ receiver_snapshot: receiver })
        .eq("id", order.order_id);
      if (snapshotError) console.error("receiver snapshot error:", snapshotError);
    }
  }

  return NextResponse.json({ ...order, receiver });
}
