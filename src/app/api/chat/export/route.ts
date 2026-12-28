import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildChatExport, type ExportedConversation, type ExportedMessage } from "@/lib/chat-export";

export const maxDuration = 30;

const MAX_CONVERSATIONS = 200;
const MAX_MESSAGES = 20000;

type MessageRow = { conversation_id: string; role: string; content: string; created_at: string };

/** Lahat ng usapan ng user, isang file — kasama ang mga mensahe. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: conversations, error: conversationError } = await supabase
    .from("chat_conversations")
    .select("id, title, updated_at")
    .order("updated_at", { ascending: false })
    .limit(MAX_CONVERSATIONS);

  if (conversationError) {
    console.error("export conversation error:", conversationError);
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }

  const ids = (conversations ?? []).map((row) => row.id);
  let messages: MessageRow[] = [];

  if (ids.length > 0) {
    const { data, error } = await supabase
      .from("chat_messages")
      .select("conversation_id, role, content, created_at")
      .in("conversation_id", ids)
      .in("role", ["user", "assistant"])
      .order("created_at", { ascending: true })
      .limit(MAX_MESSAGES);

    if (error) {
      console.error("export message error:", error);
      return NextResponse.json({ error: "unavailable" }, { status: 503 });
    }
    messages = (data ?? []) as MessageRow[];
  }

  const grouped = new Map<string, ExportedMessage[]>();
  for (const message of messages) {
    const list = grouped.get(message.conversation_id) ?? [];
    list.push({
      role: message.role as ExportedMessage["role"],
      content: message.content,
      created_at: message.created_at,
    });
    grouped.set(message.conversation_id, list);
  }

  const exported: ExportedConversation[] = (conversations ?? []).map((row) => ({
    title: row.title,
    updated_at: row.updated_at,
    messages: grouped.get(row.id) ?? [],
  }));

  const body = JSON.stringify(buildChatExport(exported), null, 2);
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="skinsight-chats-${stamp}.json"`,
      "cache-control": "no-store",
    },
  });
}
