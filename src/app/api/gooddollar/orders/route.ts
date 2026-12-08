import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CELO_CHAIN_ID,
  GOODDOLLAR_TOKEN_ADDRESS,
  createGoodDollarQuote,
  getPaymentAuthorizationMessage,
  normalizeAddress,
} from "@/lib/gooddollar";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { packId?: unknown; payerAddress?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }
  if (typeof body.packId !== "string" || body.packId.length > 64) {
    return NextResponse.json({ error: "invalid pack" }, { status: 400 });
  }
  const payerAddress = normalizeAddress(body.payerAddress);
  if (!payerAddress) return NextResponse.json({ error: "invalid wallet address" }, { status: 400 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "payment service is not configured" }, { status: 503 });

  const { data: pack, error: packError } = await admin
    .from("scan_packs")
    .select("id, price_php, credits")
    .eq("id", body.packId)
    .eq("active", true)
    .maybeSingle();
  if (packError || !pack) {
    return NextResponse.json({ error: "credit pack not found" }, { status: 404 });
  }

  try {
    const quote = await createGoodDollarQuote({
      phpPrice: pack.price_php,
      payerAddress,
    });
    const { data: order, error: insertError } = await admin
      .from("gooddollar_payment_orders")
      .insert({
        user_id: user.id,
        pack_id: pack.id,
        price_php: pack.price_php,
        credits: pack.credits,
        chain_id: CELO_CHAIN_ID,
        token_address: GOODDOLLAR_TOKEN_ADDRESS,
        payer_address: payerAddress,
        receiver_address: quote.receiverAddress,
        rate_php: quote.phpPerG.toString(),
        rate_updated_at: quote.rateUpdatedAt,
        required_amount_wei: quote.requiredAmountWei,
        send_amount_wei: quote.sendAmountWei,
        estimated_fee_wei: quote.estimatedFeeWei,
        sender_pays_fee: quote.senderPaysFee,
        expires_at: quote.expiresAt,
        status: "awaiting_signature",
      })
      .select("id, payer_address, receiver_address, send_amount_wei, expires_at")
      .single();

    if (insertError || !order) {
      console.error("Could not create GoodDollar order", insertError);
      return NextResponse.json({ error: "could not create payment order" }, { status: 500 });
    }

    return NextResponse.json({
      orderId: order.id,
      authorizationMessage: getPaymentAuthorizationMessage(order),
      quote,
    });
  } catch (error) {
    console.error("GoodDollar quote creation failed", error);
    return NextResponse.json(
      { error: "Could not get a fresh G$/PHP quote or fee estimate. Please try again shortly." },
      { status: 503 },
    );
  }
}
