import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const PLAN_CODES = new Set(["basic", "plus", "pro"]);

/** Gumagawa ng GCash order. Ang presyo ay galing sa plan_versions, hindi sa browser. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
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

  return NextResponse.json(data);
}
