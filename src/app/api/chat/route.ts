import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";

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
});

const SYSTEM_PROMPT = `You are the SkinSight AI skincare assistant.
- Answer general skincare questions in plain, friendly language.
- If a recent skin analysis summary is provided, you may reference it to personalize answers.
- You are NOT a dermatologist and must not diagnose disease, prescribe medication, or claim certainty.
- Recommend generic ingredients and gentle routines; always mention patch testing and advise seeing a dermatologist for persistent or severe concerns.
- Keep answers concise (a few short paragraphs or a short list).`;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  let openai;
  try {
    openai = getOpenAI();
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 },
    );
  }

  const { data: latestReport } = await supabase
    .from("reports")
    .select("summary")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const context = latestReport?.summary
    ? `\n\nLatest skin analysis summary (for context only): ${latestReport.summary}`
    : "";

  try {
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0.4,
      messages: [
        { role: "system", content: SYSTEM_PROMPT + context },
        ...parsed.messages,
      ],
    });

    const reply =
      completion.choices[0]?.message?.content ??
      "Sorry, I could not generate a response.";

    const lastUser = [...parsed.messages]
      .reverse()
      .find((m) => m.role === "user");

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
      { error: "The assistant is unavailable right now. Please try again." },
      { status: 500 },
    );
  }
}
