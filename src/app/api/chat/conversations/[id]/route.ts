import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeTitle } from "@/lib/conversations";
import { getChatProvider } from "@/lib/providers";

export const maxDuration = 15;

const patchSchema = z
  .object({
    title: z.string().max(400).optional(),
    pinned: z.boolean().optional(),
  })
  .refine((value) => value.title !== undefined || value.pinned !== undefined, {
    message: "walang babaguhin",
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
      .select("id, filename, pages, chars, image_path")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  if (error) {
    console.error("conversation messages error:", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const documentRow = documents?.[0];
  let document: Record<string, unknown> | null = documentRow ?? null;
  if (documentRow?.pages === 0) {
    let modelSupportsImages: boolean | null = null;
    try {
      modelSupportsImages = getChatProvider().supportsImages;
    } catch {
      // Unknown is safer than implying the original image will be sent.
    }
    const safeDocument = {
      id: documentRow.id,
      filename: documentRow.filename,
      pages: documentRow.pages,
      chars: documentRow.chars,
    };
    document = {
      ...safeDocument,
      imageStatus: { originalStored: Boolean(documentRow.image_path), modelSupportsImages },
    };
  } else if (documentRow) {
    document = {
      id: documentRow.id,
      filename: documentRow.filename,
      pages: documentRow.pages,
      chars: documentRow.chars,
    };
  }

  return NextResponse.json({
    conversation,
    messages: data ?? [],
    document,
  });
}

/** Palitan ang pamagat, o i-pin sa taas. */
export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "invalid" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const update: { title?: string; pinned?: boolean } = {};
  try {
    const parsed = patchSchema.parse(await request.json());
    if (parsed.title !== undefined) {
      const cleaned = sanitizeTitle(parsed.title);
      if (!cleaned) return NextResponse.json({ error: "invalid" }, { status: 400 });
      update.title = cleaned;
    }
    if (parsed.pinned !== undefined) update.pinned = parsed.pinned;
  } catch {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("chat_conversations")
    .update(update)
    .eq("id", id)
    .select("id, title, updated_at, pinned")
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

  const { data: documents, error: documentsError } = await supabase
    .from("chat_documents")
    .select("image_path")
    .eq("conversation_id", id);
  if (documentsError) console.error("conversation image lookup error:", documentsError);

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

  const imagePaths = (documents ?? []).map((document) => document.image_path).filter(Boolean) as string[];
  if (imagePaths.length) {
    const admin = createAdminClient();
    if (!admin) {
      console.error("conversation image cleanup skipped: service role unavailable");
    } else {
      const { error: storageError } = await admin.storage.from("chat-images").remove(imagePaths);
      if (storageError) console.error("conversation image cleanup error:", storageError);
    }
  }

  return NextResponse.json({ ok: true });
}
