import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 15;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tinatanggal ang text ng PDF — hindi na ito maipapadala sa susunod na tanong. */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("chat_documents")
    .delete()
    .eq("id", id)
    .select("id, image_path")
    .maybeSingle();

  if (error) {
    console.error("document delete error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (data.image_path) {
    const admin = createAdminClient();
    if (!admin) {
      console.error("chat image delete skipped: service role unavailable");
    } else {
      const { error: storageError } = await admin.storage.from("chat-images").remove([data.image_path]);
      if (storageError) console.error("chat image delete error:", storageError);
    }
  }

  return NextResponse.json({ ok: true });
}
