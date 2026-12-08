import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  GOODDOLLAR_TOKEN_ADDRESS,
  PAYMENT_CONFIRMATIONS,
  PAYMENT_GRACE_MS,
  readGoodDollarPaymentTransfer,
} from "@/lib/gooddollar";
import { isHash } from "viem";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { orderId?: unknown; txHash?: unknown; topupQuoteId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }
  if (
    typeof body.orderId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.orderId) ||
    typeof body.txHash !== "string" ||
    !isHash(body.txHash)
  ) {
    return NextResponse.json({ error: "invalid payment reference" }, { status: 400 });
  }
  if (body.topupQuoteId !== undefined && (
    typeof body.topupQuoteId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.topupQuoteId)
  )) {
    return NextResponse.json({ error: "invalid top-up quote" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "payment service is not configured" }, { status: 503 });

  const { data: order, error: orderError } = await admin
    .from("gooddollar_payment_orders")
    .select("id, user_id, token_address, payer_address, receiver_address, required_amount_wei, send_amount_wei, status, expires_at, created_at, credits")
    .eq("id", body.orderId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (orderError || !order) return NextResponse.json({ error: "payment order not found" }, { status: 404 });
  if (order.status === "paid") return NextResponse.json({ status: "paid", credits: order.credits });
  if (!["awaiting_payment", "confirming", "underpaid"].includes(order.status)) {
    return NextResponse.json({ error: "payment order is not ready for verification" }, { status: 409 });
  }
  if (order.token_address.toLowerCase() !== GOODDOLLAR_TOKEN_ADDRESS.toLowerCase()) {
    return NextResponse.json({ error: "payment token configuration mismatch" }, { status: 409 });
  }

  let topupQuote: { id: string; required_amount_wei: string; send_amount_wei: string; expires_at: string; status: string } | null = null;
  if (body.topupQuoteId) {
    const { data, error } = await admin
      .from("gooddollar_payment_topup_quotes")
      .select("id, required_amount_wei, send_amount_wei, expires_at, status")
      .eq("id", body.topupQuoteId)
      .eq("order_id", order.id)
      .maybeSingle();
    if (error || !data || data.status !== "quoted" && data.status !== "used") {
      return NextResponse.json({ error: "top-up quote not found or already invalid" }, { status: 404 });
    }
    if (Date.parse(data.expires_at) <= Date.now()) {
      return NextResponse.json({ error: "top-up quote expired" }, { status: 410 });
    }
    topupQuote = data;
  }

  try {
    const transfer = await readGoodDollarPaymentTransfer({
      transactionHash: body.txHash as `0x${string}`,
      payerAddress: order.payer_address as `0x${string}`,
      receiverAddress: order.receiver_address as `0x${string}`,
      minimumSendAmountWei: BigInt(topupQuote?.send_amount_wei ?? order.send_amount_wei),
      minimumAmountWei: BigInt(topupQuote?.required_amount_wei ?? order.required_amount_wei),
    });

    const transactionTimeMs = transfer.blockTimestamp * 1000;
    const orderCreatedAtMs = Date.parse(order.created_at);
    const quoteExpiryMs = Date.parse(order.expires_at);
    if (transactionTimeMs < orderCreatedAtMs || transactionTimeMs > quoteExpiryMs + PAYMENT_GRACE_MS) {
      await admin
        .from("gooddollar_payment_orders")
        .update({ status: "expired" })
        .eq("id", order.id)
        .neq("status", "paid");
      return NextResponse.json({ error: "transaction was mined outside the payment quote window" }, { status: 410 });
    }

    const { data: existingPayment, error: existingError } = await admin
      .from("gooddollar_payment_transactions")
      .select("id, order_id, received_amount_wei, status")
      .eq("tx_hash", body.txHash.toLowerCase())
      .maybeSingle();
    if (existingError) throw existingError;
    if (existingPayment && existingPayment.order_id !== order.id) {
      return NextResponse.json({ error: "transaction hash was already used" }, { status: 409 });
    }

    let paymentId = existingPayment?.id;
    if (!existingPayment) {
      const { data: inserted, error: insertError } = await admin
        .from("gooddollar_payment_transactions")
        .insert({
          order_id: order.id,
          topup_quote_id: topupQuote?.id ?? null,
          tx_hash: body.txHash.toLowerCase(),
          received_amount_wei: transfer.receivedAmountWei.toString(),
          block_number: transfer.blockNumber.toString(),
          status: transfer.confirmations >= PAYMENT_CONFIRMATIONS ? "confirmed" : "confirming",
          confirmed_at: transfer.confirmations >= PAYMENT_CONFIRMATIONS ? new Date().toISOString() : null,
        })
        .select("id")
        .single();
      if (insertError || !inserted) {
        console.error("Could not record GoodDollar payment transaction", insertError);
        if (insertError?.code === "23505") {
          return NextResponse.json({ error: "this top-up quote or transaction was already used" }, { status: 409 });
        }
        return NextResponse.json({ error: "could not record payment transaction" }, { status: 500 });
      }
      paymentId = inserted.id;
      if (topupQuote) {
        const { error: usedError } = await admin
          .from("gooddollar_payment_topup_quotes")
          .update({ status: "used" })
          .eq("id", topupQuote.id)
          .eq("status", "quoted");
        if (usedError) throw usedError;
      }
    }

    if (transfer.confirmations < PAYMENT_CONFIRMATIONS) {
      await admin
        .from("gooddollar_payment_orders")
        .update({ status: "confirming" })
        .eq("id", order.id)
        .neq("status", "paid");
      return NextResponse.json({
        status: "confirming",
        confirmations: transfer.confirmations,
        requiredConfirmations: PAYMENT_CONFIRMATIONS,
        receivedAmountWei: transfer.receivedAmountWei.toString(),
      });
    }

    const { error: confirmedError } = await admin
      .from("gooddollar_payment_transactions")
      .update({ status: "confirmed", confirmed_at: new Date().toISOString() })
      .eq("id", paymentId);
    if (confirmedError) throw confirmedError;

    const { data: payments, error: paymentsError } = await admin
      .from("gooddollar_payment_transactions")
      .select("received_amount_wei")
      .eq("order_id", order.id)
      .eq("status", "confirmed");
    if (paymentsError) throw paymentsError;
    const totalReceivedWei = (payments ?? []).reduce(
      (sum, payment) => sum + BigInt(payment.received_amount_wei),
      0n,
    );
    const requiredAmountWei = BigInt(order.required_amount_wei);

    if (totalReceivedWei < requiredAmountWei) {
      await admin
        .from("gooddollar_payment_orders")
        .update({ status: "underpaid" })
        .eq("id", order.id)
        .neq("status", "paid");
      return NextResponse.json({
        status: "underpaid",
        receivedAmountWei: totalReceivedWei.toString(),
        requiredAmountWei: requiredAmountWei.toString(),
        remainingAmountWei: (requiredAmountWei - totalReceivedWei).toString(),
      });
    }

    const { data: settled, error: settleError } = await admin.rpc("settle_gooddollar_payment", {
      p_order_id: order.id,
    });
    if (settleError || settled !== true) {
      console.error("Could not settle verified GoodDollar payment", settleError);
      return NextResponse.json({ error: "verified payment could not be settled; contact support" }, { status: 500 });
    }

    return NextResponse.json({ status: "paid", credits: order.credits });
  } catch (error) {
    console.error("GoodDollar payment verification failed", error);
    return NextResponse.json(
      { error: "Could not verify this Celo payment yet. Check the transaction hash and try again." },
      { status: 503 },
    );
  }
}
