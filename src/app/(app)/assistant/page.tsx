import { createClient } from "@/lib/supabase/server";
import { chatHistoryCutoff } from "@/lib/chat-limit";
import { AssistantChat } from "./assistant-chat";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string; q?: string }>;
}) {
  const { report, q } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile: { username: string | null; full_name: string | null } | null = null;
  let historyRows: { role: string; content: string }[] = [];

  if (user) {
    const { data } = await supabase
      .from("profiles")
      .select("username, full_name")
      .eq("id", user.id)
      .maybeSingle();
    profile = data;

    const { data: rows } = await supabase
      .from("chat_messages")
      .select("role, content")
      .gte("created_at", chatHistoryCutoff())
      .order("created_at", { ascending: true })
      .limit(200);
    historyRows = rows ?? [];
  }

  const { data: latestReport } = await supabase
    .from("reports")
    .select("id")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const initialMessages = historyRows
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  return (
    <AssistantChat
      reportId={report && UUID.test(report) ? report : (latestReport?.id ?? null)}
      initialQuestion={q?.trim() ? q.trim().slice(0, 500) : null}
      initialMessages={initialMessages}
      userName={profile?.full_name || profile?.username || null}
    />
  );
}
