import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isPushConfigured } from "@/lib/push";
import { sendOrderStatusPush, type ReviewedOrder } from "@/lib/order-status-alert";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Tinatawag ng admin pagkatapos ng approve/decline. Hiwalay sa database
 * webhook para hindi na kailangan ng pangalawang webhook setup — gumagana
 * agad kahit Insert-only ang naka-configure.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");
  if (adminError || isAdmin !== true) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let orderId: number;
  try {
    const body = await request.json();
    orderId = Number(body?.orderId);
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return NextResponse.json({ error: "invalid order id" }, { status: 400 });
  }

  if (!isPushConfigured()) {
    return NextResponse.json({ skipped: "push not configured" });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "service role key missing" }, { status: 500 });

  const { data: order, error } = await admin
    .from("orders")
    .select("id, user_id, status, credits, decline_reason")
    .eq("id", orderId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!order) return NextResponse.json({ error: "no order" }, { status: 404 });

  if (order.status !== "approved" && order.status !== "declined") {
    return NextResponse.json({ skipped: "order still pending" });
  }

  const result = await sendOrderStatusPush(order as ReviewedOrder);
  return NextResponse.json(result);
}
