import { createClient } from "@/lib/supabase/server";
import { chatHistoryCutoff, CHAT_SEARCH_DAILY_LIMIT, startOfManilaDay } from "@/lib/chat-limit";
import { readCreditSummary } from "@/lib/credits";
import { getChatProvider } from "@/lib/providers";
import { AssistantChat } from "./assistant-chat";
import type { ChatQuota } from "@/components/assistant/use-assistant-chat";

/** Maliit na adaptor para sa plan flags mula sa my_plan(). */
function toPlanInfo(raw: unknown) {
  const data = (raw ?? {}) as { flags?: Record<string, unknown>; plan_code?: string };
  const flags = (data.flags ?? {}) as Record<string, unknown>;
  if (!data.plan_code) return null;
  return {
    code: data.plan_code,
    maxChars: Number(flags.max_chars) || 32000,
    maxInputTokens: Number(flags.max_input_tokens) || 4096,
    maxOutputTokens: Number(flags.max_output_tokens) || 4096,
    report: flags.report === true,
    pdf: flags.pdf === true,
    imageQuality: flags.image_quality === "hd" ? ("hd" as const) : ("standard" as const),
    dailyChatLimit: typeof flags.daily_chat_limit === "number" ? flags.daily_chat_limit : null,
    imagesPerPeriod: typeof flags.images_per_period === "number" ? flags.images_per_period : null,
  };
}

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; c?: string; new?: string }>;
}) {
  const { q, c, new: wantsNew } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile: { username: string | null; full_name: string | null } | null = null;
  let historyRows: { role: string; content: string }[] = [];
  let quota: ChatQuota | null = null;
  let conversations: { id: string; title: string; updated_at: string }[] = [];
  let activeConversationId: string | null = null;
  let activeDocument: {
    id: string;
    filename: string;
    pages: number;
    imageStatus?: { originalStored: boolean; modelSupportsImages: boolean | null };
  } | null = null;
  let conversationsUnavailable = false;

  if (user) {
    const { data } = await supabase
      .from("profiles")
      .select("username, full_name")
      .eq("id", user.id)
      .maybeSingle();
    profile = data;

    const { data: conversationRows, error: conversationsError } = await supabase
      .from("chat_conversations")
      .select("id, title, updated_at")
      .order("updated_at", { ascending: false })
      .limit(50);
    conversations = conversationRows ?? [];
    // Halimbawa: hindi pa naka-run ang 0043. Huwag itong itago — kung hindi,
    // mukhang "walang usapan" ang lahat at walang palatandaan kung bakit.
    if (conversationsError) {
      conversationsUnavailable = true;
      console.error("conversation list error:", conversationsError);
    }

    // Galing sa landing page ang tanong: bagong usapan ito, hindi dagdag sa
    // lumang thread. `c` ang piniling usapan sa menu; `new=1` ay blangkong chat.
    if (!q?.trim() && wantsNew !== "1") {
      const chosen = c && conversations.some((row) => row.id === c) ? c : null;
      activeConversationId = chosen ?? conversations[0]?.id ?? null;
    }

    if (activeConversationId) {
      const { data: rows } = await supabase
        .from("chat_messages")
        .select("role, content")
        .eq("conversation_id", activeConversationId)
        .gte("created_at", chatHistoryCutoff())
        .order("created_at", { ascending: true })
        .limit(200);
      historyRows = rows ?? [];

      const { data: documents } = await supabase
        .from("chat_documents")
        .select("id, filename, pages, image_path")
        .eq("conversation_id", activeConversationId)
        .order("created_at", { ascending: false })
        .limit(1);
      const row = documents?.[0];
      if (row) {
        let modelSupportsImages: boolean | null = null;
        try {
          modelSupportsImages = getChatProvider().supportsImages;
        } catch {
          // Unknown is safer than suggesting the original image will be sent.
        }
        activeDocument = {
          id: row.id,
          filename: row.filename,
          pages: row.pages,
          ...(row.pages === 0
            ? { imageStatus: { originalStored: Boolean(row.image_path), modelSupportsImages } }
            : {}),
        };
      }
    }

    // Hinihingi ang trial dito, bago basahin ang balanse: kung sa unang
    // mensahe lang ito, 0 ang bubungad sa bagong account. Idempotent — kapag
    // may grant na, already_claimed lang ang sagot.
    await supabase.rpc("claim_trial_credits");

    const [summary, planRow, { count: searchesToday }] = await Promise.all([
      readCreditSummary(supabase),
      supabase.rpc("my_plan"),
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
        plan: toPlanInfo(planRow?.data),
      };
    }
  }

  const initialMessages = historyRows
    .filter((m) => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  return (
    <AssistantChat
      key={activeConversationId ?? "new"}
      initialQuestion={q?.trim() ? q.trim().slice(0, 500) : null}
      initialMessages={initialMessages}
      initialQuota={quota}
      initialConversations={conversations}
      initialConversationId={activeConversationId}
      initialDocument={activeDocument}
      conversationsUnavailable={conversationsUnavailable}
      userName={profile?.full_name || profile?.username || null}
    />
  );
}
