import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CONVERSATION_TITLE } from "@/lib/conversations";

export const maxDuration = 15;

const createSchema = z.object({
  title: z.string().trim().min(1).max(60).optional(),
});

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
});

/** Listahan ng usapan, pinakabago muna. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("chat_conversations")
    .select("id, title, created_at, updated_at, pinned")
    .order("pinned", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(200);

  if (error) {
    console.error("conversation list error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  return NextResponse.json({ conversations: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let title = DEFAULT_CONVERSATION_TITLE;
  try {
    const parsed = createSchema.parse(await request.json().catch(() => ({})));
    if (parsed.title) title = parsed.title;
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("chat_conversations")
    .insert({ user_id: user.id, title })
    .select("id, title, created_at, updated_at")
    .single();

  if (error || !data) {
    console.error("conversation create error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  return NextResponse.json({ conversation: data }, { status: 201 });
}

/** Burahin ang marami nang sabay — isang request, hindi isa-isa. */
export async function DELETE(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let ids: string[];
  try {
    ids = bulkDeleteSchema.parse(await request.json()).ids;
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  // Sinasala ng RLS ang hindi pag-aari ng user, kaya ligtas kahit anong id.
  const { data, error } = await supabase.from("chat_conversations").delete().in("id", ids).select("id");

  if (error) {
    console.error("conversation bulk delete error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  return NextResponse.json({ deleted: data?.length ?? 0 });
}
