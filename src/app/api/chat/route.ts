import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";
import { normalizeLanguage } from "@/lib/language";
import { getLanguage } from "@/lib/language-server";
import { CHAT_MAX_DAILY_LIMIT, chatHistoryCutoff, dailyChatLimit, startOfManilaDay } from "@/lib/chat-limit";
import { purchasedCredits } from "@/lib/chat-quota";
import { reportDigest } from "@/lib/report-digest";
import type { SkinReportData } from "@/lib/types";

export const maxDuration = 60;

const bodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      }),
    )
    .min(1)
    .max(20),
  language: z.enum(["en", "fil"]).optional(),
  /** Kapag galing sa isang partikular na ulat — hindi lang sa pinakabago. */
  reportId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    .optional(),
});

function systemPrompt(language: "en" | "fil") {
  const responseLanguage =
    language === "en"
      ? "natural, clear English"
      : "natural, conversational Filipino — how people actually talk in the Philippines. Taglish is fine for everyday tech words (scan, credits, routine, analysis, skin type). Short sentences. Avoid deep or formal Tagalog words like 'pagsusuri', 'ulat', 'kadalasan', or 'samakatuwid'.";
  return `You are SkinSight AI by Bebet, a careful skincare assistant.\n- Always answer in ${responseLanguage}, regardless of the language used by the user.\n- Answer general skincare questions in a friendly, easy-to-understand way.\n- When a skin analysis is provided, use it to answer questions about the user's own result: explain what a finding means, why an ingredient was suggested, and what to do first.
- Never invent findings that are not in the provided analysis. If the analysis does not cover something, say so.\n- You are NOT a dermatologist: do not diagnose diseases, prescribe medication, or present estimates as certain.\n- Suggest general skincare ingredients and gentle routines; recommend patch testing and consulting a dermatologist for persistent or severe concerns.\n- Never recommend allergies or ingredients to avoid listed in the profile. Do not assume no allergies when none are listed; remind the user to check the complete ingredient list.\n- Keep responses concise (a few short paragraphs or brief bullets).`;
}

export async function POST(request: Request) {
  const savedLanguage = await getLanguage();
  const savedEnglish = savedLanguage === "en";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: savedEnglish ? "You are not authorized to access this." : "Hindi awtorisado ang pag-access" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: savedEnglish ? "The request is invalid." : "Hindi wastong laman ng kahilingan" }, { status: 400 });
  }

  const language = normalizeLanguage(parsed.language ?? savedLanguage);
  const english = language === "en";

  let openai;
  try {
    openai = getOpenAI();
  } catch (error) {
    console.error("chat model configuration error:", error);
    return NextResponse.json({ error: english ? "The AI assistant is not configured right now." : "Hindi pa naka-configure ang katulong na AI sa ngayon." }, { status: 500 });
  }

  const reportQuery = supabase.from("reports").select("summary, data, created_at");
  const { data: latestReport } = parsed.reportId
    ? await reportQuery.eq("id", parsed.reportId).maybeSingle()
    : await reportQuery.order("created_at", { ascending: false }).limit(1).maybeSingle();

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("allergies")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("chat profile lookup error:", profileError);
    return NextResponse.json(
      { error: english ? "Your allergy settings could not be loaded. Please try again." : "Hindi mabasa ang allergy settings mo. Pakisubukan muli." },
      { status: 500 },
    );
  }

  const [{ count: sentToday, error: quotaError }, purchased] = await Promise.all([
    supabase
      .from("chat_messages")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("role", "user")
      .gte("created_at", startOfManilaDay()),
    purchasedCredits(supabase),
  ]);

  const dailyLimit = dailyChatLimit(purchased);

  if (quotaError) {
    console.error("chat quota lookup error:", quotaError);

    // Permission/schema ang problema, hindi transient — walang saysay ang "retry".
    // Karaniwang dahilan: hindi pa naipatakbo ang 0018 migration.
    const misconfigured = ["42501", "42P01", "PGRST205"].includes(quotaError.code ?? "");
    if (misconfigured) {
      return NextResponse.json(
        {
          error: english
            ? "The assistant is not fully set up yet. Please contact support."
            : "Hindi pa kumpleto ang setup ng katulong. Makipag-ugnayan sa support.",
        },
        { status: 503 },
      );
    }

    return NextResponse.json(
      { error: english ? "Your chat limit could not be checked. Please try again." : "Hindi mabasa ang chat limit mo. Pakisubukan muli." },
      { status: 500 },
    );
  }

  if ((sentToday ?? 0) >= dailyLimit) {
    const canBuyMore = dailyLimit < CHAT_MAX_DAILY_LIMIT;
    return NextResponse.json(
      {
        error: english
          ? canBuyMore
            ? `You have used all ${dailyLimit} questions for today. Buy a credit pack to raise your daily limit.`
            : `You have used all ${dailyLimit} questions for today. Come back tomorrow.`
          : canBuyMore
            ? `Naubos mo na ang ${dailyLimit} tanong ngayong araw. Bumili ng credit pack para madagdagan ang daily limit mo.`
            : `Naubos mo na ang ${dailyLimit} tanong ngayong araw. Bumalik bukas.`,
        code: "chat_daily_limit",
        limit: dailyLimit,
        remaining: 0,
      },
      { status: 429 },
    );
  }

  const digest = reportDigest(latestReport?.data as SkinReportData | null);
  const context = digest
    ? `\n\nTHE USER'S OWN SKIN ANALYSIS (from their face scan — this is the result they are asking about):\n${digest}`
    : latestReport?.summary
      ? `\n\nLatest skin analysis summary (context only): ${latestReport.summary}`
      : "";
  const allergyContext = profile?.allergies?.trim()
    ? `\n\nUSER-REPORTED ALLERGIES / INGREDIENTS TO AVOID: ${profile.allergies.trim()}. Do not suggest these; when uncertain about related ingredients, do not recommend them and advise checking with a dermatologist or pharmacist.`
    : "\n\nNo allergies are listed in the profile. Do not assume the user has no allergies; remind them to check the ingredient list.";

  try {
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0.4,
      messages: [
        { role: "system", content: systemPrompt(language) + context + allergyContext },
        ...parsed.messages,
      ],
    });

    const reply = completion.choices[0]?.message?.content ??
      (english ? "Sorry, I couldn't generate a response. Please try again." : "Paumanhin, hindi ako nakabuo ng sagot. Pakisubukan muli.");

    const lastUser = [...parsed.messages].reverse().find((message) => message.role === "user");
    if (lastUser) {
      await supabase.from("chat_messages").insert([
        { user_id: user.id, role: "user", content: lastUser.content },
        { user_id: user.id, role: "assistant", content: reply },
      ]);

      // 30 araw lang ang itinatago. Isinasabay sa aktibong user para hindi
      // kailangan ng cron job.
      const { error: pruneError } = await supabase
        .from("chat_messages")
        .delete()
        .eq("user_id", user.id)
        .lt("created_at", chatHistoryCutoff());
      if (pruneError) console.error("chat history prune error:", pruneError);
    }

    return NextResponse.json({
      reply,
      limit: dailyLimit,
      remaining: Math.max(0, dailyLimit - (sentToday ?? 0) - 1),
    });
  } catch (error) {
    console.error("chat route error:", error);
    return NextResponse.json(
      { error: english ? "The assistant is unavailable right now. Please try again." : "Hindi available ang katulong sa ngayon. Pakisubukan muli." },
      { status: 500 },
    );
  }
}
