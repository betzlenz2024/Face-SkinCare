import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Signed URL para sa GCash receipt. Private ang bucket, at ang storage policy
 * ay para lang sa sariling folder — kaya service role ang gamit ng admin.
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

  const orderId = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    return NextResponse.json({ error: "invalid id" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "service role missing" }, { status: 500 });

  const { data: evidence, error } = await admin
    .from("gcash_evidence")
    .select("object_key")
    .eq("order_id", orderId)
    .order("submitted_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!evidence?.object_key) return NextResponse.json({ error: "no receipt" }, { status: 404 });

  const { data: signed, error: signError } = await admin.storage
    .from("payment-proofs")
    .createSignedUrl(evidence.object_key, 300);

  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ error: signError?.message ?? "sign failed" }, { status: 500 });
  }

  return NextResponse.json({ url: signed.signedUrl });
}
