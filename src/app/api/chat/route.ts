import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";
import { normalizeLanguage } from "@/lib/language";
import { getLanguage } from "@/lib/language-server";
import { CHAT_DAILY_LIMIT, startOfManilaDay } from "@/lib/chat-limit";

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
});

function systemPrompt(language: "en" | "fil") {
  const responseLanguage = language === "en" ? "natural, clear English" : "natural at malinaw na Filipino";
  return `You are SkinSight AI by Bebet, a careful skincare assistant.\n- Always answer in ${responseLanguage}, regardless of the language used by the user.\n- Answer general skincare questions in a friendly, easy-to-understand way.\n- Use the latest skin analysis summary if provided, only as context.\n- You are NOT a dermatologist: do not diagnose diseases, prescribe medication, or present estimates as certain.\n- Suggest general skincare ingredients and gentle routines; recommend patch testing and consulting a dermatologist for persistent or severe concerns.\n- Never recommend allergies or ingredients to avoid listed in the profile. Do not assume no allergies when none are listed; remind the user to check the complete ingredient list.\n- Keep responses concise (a few short paragraphs or brief bullets).`;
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

  const { data: latestReport } = await supabase
    .from("reports")
    .select("summary")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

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

  const { count: sentToday, error: quotaError } = await supabase
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("role", "user")
    .gte("created_at", startOfManilaDay());

  if (quotaError) {
    console.error("chat quota lookup error:", quotaError);
    return NextResponse.json(
      { error: english ? "Your chat limit could not be checked. Please try again." : "Hindi mabasa ang chat limit mo. Pakisubukan muli." },
      { status: 500 },
    );
  }

  if ((sentToday ?? 0) >= CHAT_DAILY_LIMIT) {
    return NextResponse.json(
      {
        error: english
          ? `You have used all ${CHAT_DAILY_LIMIT} free questions for today. Come back tomorrow.`
          : `Naubos mo na ang ${CHAT_DAILY_LIMIT} libreng tanong ngayong araw. Bumalik bukas.`,
        code: "chat_daily_limit",
      },
      { status: 429 },
    );
  }

  const context = latestReport?.summary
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
    }

    return NextResponse.json({ reply });
  } catch (error) {
    console.error("chat route error:", error);
    return NextResponse.json(
      { error: english ? "The assistant is unavailable right now. Please try again." : "Hindi available ang katulong sa ngayon. Pakisubukan muli." },
      { status: 500 },
    );
  }
}
