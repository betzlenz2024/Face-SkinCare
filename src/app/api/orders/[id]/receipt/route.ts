import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Ini-hash ng server ang totoong file sa storage. Kung ang hash ay galing sa
 * browser, makakapag-claim ang client ng hash na hindi kanya.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as
    | { reference?: unknown; objectKey?: unknown }
    | null;

  const reference = typeof body?.reference === "string" ? body.reference.slice(0, 120) : "";
  const objectKey = typeof body?.objectKey === "string" ? body.objectKey : "";

  if (!objectKey.startsWith(`${user.id}/`)) {
    return NextResponse.json({ error: "invalid object key" }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "service role missing" }, { status: 500 });
  }

  const { data: file, error: downloadError } = await admin.storage
    .from("payment-proofs")
    .download(objectKey);

  if (downloadError || !file) {
    return NextResponse.json({ error: "receipt not found" }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
    return NextResponse.json({ error: "invalid file size" }, { status: 400 });
  }

  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const { data, error } = await supabase.rpc("submit_gcash_receipt", {
    p_order_id: id,
    p_reference: reference,
    p_object_key: objectKey,
    p_sha256: sha256,
  });

  if (error) {
    console.error("submit receipt error:", error);
    return NextResponse.json({ error: "receipt failed" }, { status: 500 });
  }

  const result = data as { ok?: boolean; reason?: string } | null;
  if (result && result.ok === false) {
    return NextResponse.json(result, { status: 400 });
  }

  return NextResponse.json(result);
}
