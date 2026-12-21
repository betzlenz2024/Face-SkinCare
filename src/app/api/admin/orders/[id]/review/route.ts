import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Approve o decline. Ang activation ay nasa review_gcash_order — isang transaction. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as
    | { decision?: unknown; reference?: unknown; reason?: unknown }
    | null;

  const decision = body?.decision === "decline" ? "decline" : "approve";
  const reference = typeof body?.reference === "string" ? body.reference.slice(0, 120) : null;
  const reason = typeof body?.reason === "string" ? body.reason.slice(0, 500) : null;

  const { data, error } = await supabase.rpc("review_gcash_order", {
    p_order_id: id,
    p_decision: decision,
    p_reference: reference,
    p_reason: reason,
  });

  if (error) {
    console.error("review order error:", error);
    return NextResponse.json({ error: "review failed" }, { status: 500 });
  }

  return NextResponse.json(data);
}
