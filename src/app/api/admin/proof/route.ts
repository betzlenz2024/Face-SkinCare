import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Signed URL para sa proof of payment. Ang bucket ay private, at ang storage
 * policy ay pumapayag lang sa sariling folder — kaya kailangan ng service role
 * para makita ito ng admin.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");
  if (adminError || isAdmin !== true) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const orderId = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "service role missing" }, { status: 500 });

  const { data: order, error } = await admin
    .from("orders")
    .select("proof_path")
    .eq("id", orderId)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!order?.proof_path) return NextResponse.json({ error: "no proof" }, { status: 404 });

  const { data: signed, error: signError } = await admin.storage
    .from("payment-proofs")
    .createSignedUrl(order.proof_path, 300);

  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ error: signError?.message ?? "sign failed" }, { status: 500 });
  }

  return NextResponse.json({ url: signed.signedUrl });
}
