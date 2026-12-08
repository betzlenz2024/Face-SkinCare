import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPaymentAuthorizationMessage, recoverGoodDollarAuthorization } from "@/lib/gooddollar";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { orderId?: unknown; signature?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }
  if (
    typeof body.orderId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.orderId) ||
    typeof body.signature !== "string" ||
    !/^0x[0-9a-fA-F]{130}$/.test(body.signature)
  ) {
    return NextResponse.json({ error: "invalid authorization" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "payment service is not configured" }, { status: 503 });

  const { data: order, error: orderError } = await admin
    .from("gooddollar_payment_orders")
    .select("id, user_id, payer_address, receiver_address, send_amount_wei, expires_at, status")
    .eq("id", body.orderId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (orderError || !order) return NextResponse.json({ error: "payment order not found" }, { status: 404 });
  if (order.status === "awaiting_payment") {
    return NextResponse.json({ authorized: true, alreadyAuthorized: true });
  }
  if (order.status !== "awaiting_signature") {
    return NextResponse.json({ error: "payment order is not awaiting authorization" }, { status: 409 });
  }
  if (Date.parse(order.expires_at) <= Date.now()) {
    await admin.from("gooddollar_payment_orders").update({ status: "expired" }).eq("id", order.id);
    return NextResponse.json({ error: "payment quote expired; request a new quote" }, { status: 410 });
  }

  try {
    const message = getPaymentAuthorizationMessage(order);
    const signer = await recoverGoodDollarAuthorization(message, body.signature as `0x${string}`);
    if (signer.toLowerCase() !== order.payer_address.toLowerCase()) {
      return NextResponse.json({ error: "signature does not match the payment wallet" }, { status: 403 });
    }
  } catch (error) {
    console.warn("Invalid GoodDollar wallet authorization", error);
    return NextResponse.json({ error: "wallet signature could not be verified" }, { status: 400 });
  }

  const { data: updated, error: updateError } = await admin
    .from("gooddollar_payment_orders")
    .update({ status: "awaiting_payment", authorized_at: new Date().toISOString() })
    .eq("id", order.id)
    .eq("user_id", user.id)
    .eq("status", "awaiting_signature")
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    return NextResponse.json({ error: "payment order changed or expired; request a new quote" }, { status: 409 });
  }
  return NextResponse.json({ authorized: true });
}
