import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { exportTitle, parseChatExport, safeTimestamp } from "@/lib/chat-export";

export const maxDuration = 60;

const MESSAGE_BATCH = 200;

/**
 * Bumabalik ang usapan mula sa export file. Bagong id ang lahat — hindi
 * ipinagkakatiwala ang id mula sa file, kaya hindi makakapasok sa usapan ng
 * iba at hindi makakapatong sa mayroon na.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const raw = await request.text();
  if (!raw.trim()) return NextResponse.json({ error: "empty" }, { status: 400 });
  if (raw.length > 20_000_000) return NextResponse.json({ error: "too_large" }, { status: 413 });

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "not_json" }, { status: 400 });
  }

  const parsed = parseChatExport(json);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const now = Date.now();
  let conversations = 0;
  let messages = 0;

  for (const conversation of parsed.conversations) {
    const { data: created, error } = await supabase
      .from("chat_conversations")
      .insert({ user_id: user.id, title: exportTitle(conversation) })
      .select("id")
      .single();

    if (error || !created) {
      console.error("import conversation error:", error);
      return NextResponse.json(
        { error: "unavailable", imported: { conversations, messages } },
        { status: 503 },
      );
    }

    const rows = conversation.messages.map((message) => ({
      conversation_id: created.id,
      user_id: user.id,
      role: message.role,
      content: message.content,
      created_at: safeTimestamp(message.created_at, now),
    }));

    for (let start = 0; start < rows.length; start += MESSAGE_BATCH) {
      const { error: messageError } = await supabase
        .from("chat_messages")
        .insert(rows.slice(start, start + MESSAGE_BATCH));
      if (messageError) {
        console.error("import message error:", messageError);
        return NextResponse.json(
          { error: "unavailable", imported: { conversations, messages } },
          { status: 503 },
        );
      }
      messages += Math.min(MESSAGE_BATCH, rows.length - start);
    }

    conversations += 1;
  }

  return NextResponse.json({ imported: { conversations, messages } }, { status: 201 });
}
