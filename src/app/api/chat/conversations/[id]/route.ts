import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { sanitizeTitle } from "@/lib/conversations";

export const maxDuration = 15;

const patchSchema = z.object({
  title: z.string().max(400),
});

type Params = { params: Promise<{ id: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mga mensahe ng isang usapan, pinakaluma muna. */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: conversation, error: conversationError } = await supabase
    .from("chat_conversations")
    .select("id, title")
    .eq("id", id)
    .maybeSingle();

  if (conversationError) {
    console.error("conversation lookup error:", conversationError);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (!conversation) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const [{ data, error }, { data: documents }] = await Promise.all([
    supabase
      .from("chat_messages")
      .select("role, content, created_at")
      .eq("conversation_id", id)
      .in("role", ["user", "assistant"])
      .order("created_at", { ascending: true })
      .limit(200),
    supabase
      .from("chat_documents")
      .select("id, filename, pages, chars")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  if (error) {
    console.error("conversation messages error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  return NextResponse.json({
    conversation,
    messages: data ?? [],
    document: documents?.[0] ?? null,
  });
}

/** Palitan ang pamagat. */
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let title: string;
  try {
    const parsed = patchSchema.parse(await request.json());
    const cleaned = sanitizeTitle(parsed.title);
    if (!cleaned) return NextResponse.json({ error: "invalid" }, { status: 400 });
    title = cleaned;
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("chat_conversations")
    .update({ title })
    .eq("id", id)
    .select("id, title, updated_at")
    .maybeSingle();

  if (error) {
    console.error("conversation rename error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });

  return NextResponse.json({ conversation: data });
}

/** Burahin ang usapan kasama ang mga mensahe nito (cascade). */
export async function DELETE(_request: Request, { params }: Params) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("chat_conversations")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("conversation delete error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });

  return NextResponse.json({ ok: true });
}
