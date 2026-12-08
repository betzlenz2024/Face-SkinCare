import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PAYMENT_GRACE_MS, getFeeAdjustedSendAmount } from "@/lib/gooddollar";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { orderId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }
  if (
    typeof body.orderId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.orderId)
  ) {
    return NextResponse.json({ error: "invalid order" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "payment service is not configured" }, { status: 503 });
  const { data: order, error: orderError } = await admin
    .from("gooddollar_payment_orders")
    .select("id, payer_address, receiver_address, required_amount_wei, expires_at, status")
    .eq("id", body.orderId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (orderError || !order) return NextResponse.json({ error: "payment order not found" }, { status: 404 });
  if (order.status !== "underpaid") return NextResponse.json({ error: "order does not need a top-up" }, { status: 409 });
  const expiresAtMs = Date.parse(order.expires_at) + PAYMENT_GRACE_MS;
  if (expiresAtMs <= Date.now()) return NextResponse.json({ error: "payment quote expired" }, { status: 410 });

  const { data: payments, error: paymentsError } = await admin
    .from("gooddollar_payment_transactions")
    .select("received_amount_wei")
    .eq("order_id", order.id)
    .eq("status", "confirmed");
  if (paymentsError) return NextResponse.json({ error: "could not check received payment" }, { status: 500 });
  const received = (payments ?? []).reduce((sum, payment) => sum + BigInt(payment.received_amount_wei), 0n);
  const remaining = BigInt(order.required_amount_wei) - received;
  if (remaining <= 0n) {
    const { data: settled, error: settleError } = await admin.rpc("settle_gooddollar_payment", { p_order_id: order.id });
    if (settleError || settled !== true) return NextResponse.json({ error: "payment settlement failed" }, { status: 500 });
    return NextResponse.json({ status: "paid" });
  }

  try {
    const feeQuote = await getFeeAdjustedSendAmount(
      remaining,
      order.payer_address as `0x${string}`,
      order.receiver_address as `0x${string}`,
    );
    const { data: quote, error: quoteError } = await admin
      .from("gooddollar_payment_topup_quotes")
      .insert({
        order_id: order.id,
        required_amount_wei: remaining.toString(),
        send_amount_wei: feeQuote.sendAmountWei.toString(),
        estimated_fee_wei: feeQuote.estimatedFeeWei.toString(),
        sender_pays_fee: feeQuote.senderPaysFee,
        expires_at: new Date(expiresAtMs).toISOString(),
      })
      .select("id")
      .single();
    if (quoteError || !quote) throw quoteError ?? new Error("Could not save top-up quote");

    return NextResponse.json({
      quoteId: quote.id,
      requiredAmountWei: remaining.toString(),
      sendAmountWei: feeQuote.sendAmountWei.toString(),
      estimatedFeeWei: feeQuote.estimatedFeeWei.toString(),
      senderPaysFee: feeQuote.senderPaysFee,
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
  } catch (error) {
    console.error("Could not quote G$ payment top-up", error);
    return NextResponse.json({ error: "Could not estimate the G$ transfer fee. Try again shortly." }, { status: 503 });
  }
}
