import { createClient } from "@/lib/supabase/server";
import { chatHistoryCutoff, CHAT_SEARCH_DAILY_LIMIT, startOfManilaDay } from "@/lib/chat-limit";
import { readCreditSummary } from "@/lib/credits";
import { AssistantChat } from "./assistant-chat";

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile: { username: string | null; full_name: string | null } | null = null;
  let historyRows: { role: string; content: string }[] = [];
  let quota: {
    available: number;
    planCode: string | null;
    isTrial: boolean;
    expiresAt: string | null;
    searchLimit: number;
    searchRemaining: number;
  } | null = null;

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

    const [summary, { count: searchesToday }] = await Promise.all([
      readCreditSummary(supabase),
      supabase
        .from("search_usage")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .gte("created_at", startOfManilaDay()),
    ]);

    if (summary) {
      quota = {
        available: summary.available,
        planCode: summary.plan_code,
        isTrial: summary.is_trial,
        expiresAt: summary.expires_at,
        searchLimit: CHAT_SEARCH_DAILY_LIMIT,
        searchRemaining: Math.max(0, CHAT_SEARCH_DAILY_LIMIT - (searchesToday ?? 0)),
      };
    }
  }

  const initialMessages = historyRows
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  return (
    <AssistantChat
      reportId={null}
      initialQuestion={q?.trim() ? q.trim().slice(0, 500) : null}
      initialMessages={initialMessages}
      initialQuota={quota}
      userName={profile?.full_name || profile?.username || null}
    />
  );
}
