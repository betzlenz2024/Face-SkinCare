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

const SYSTEM_PROMPT = `Ikaw ang katulong ng SkinSight AI by Bebet sa pangangalaga ng balat.
- Laging sumagot sa natural at malinaw na Filipino, anuman ang wikang ginamit ng gumagamit.
- Sagutin ang mga pangkalahatang tanong tungkol sa pangangalaga ng balat sa magiliw at madaling maunawaang pananalita.
- Kung may ibinigay na buod ng pinakabagong pagsusuri sa balat, maaari mo itong gamitin para maiangkop ang sagot.
- HINDI ka dermatologist; huwag magbigay ng diyagnosis ng sakit, magreseta ng gamot, o mag-angking tiyak ang anumang pagtataya.
- Magmungkahi ng mga pangkalahatang sangkap at banayad na rutin; laging banggitin ang paunang pagsubok ng produkto at imungkahing magpatingin sa dermatologist kung nagpapatuloy o malubha ang alalahanin.
- Kung may allergy o sangkap na dapat iwasan sa profile, huwag magrekomenda ng mga iyon. Huwag ipagpalagay na walang allergy kung walang nakatala; ipaalalang suriin ang buong ingredient list.
- Panatilihing maikli ang sagot (ilang maiikling talata o maikling talaan).`;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Hindi awtorisado ang pag-access" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Hindi wastong laman ng kahilingan" }, { status: 400 });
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

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("allergies")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("chat profile lookup error:", profileError);
    return NextResponse.json(
      { error: "Hindi mabasa ang allergy settings mo. Pakisubukan muli." },
      { status: 500 },
    );
  }

  const context = latestReport?.summary
    ? `\n\nPinakabagong buod ng pagsusuri sa balat (konteksto lamang): ${latestReport.summary}`
    : "";
  const allergyContext = profile?.allergies?.trim()
    ? `\n\nMGA ALLERGY / DAPAT IWASAN na ibinigay ng gumagamit: ${profile.allergies.trim()}. Huwag magmungkahi ng mga ito; kung may pagdududa sa kaugnay na sangkap, huwag itong irekomenda at payuhang beripikahin sa dermatologist o parmasyutiko.`
    : "\n\nWalang nakatalang allergy sa profile. Huwag ipagpalagay na walang allergy; paalalahanan ang gumagamit na basahin ang ingredient list.";

  try {
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0.4,
      messages: [
        { role: "system", content: SYSTEM_PROMPT + context + allergyContext },
        ...parsed.messages,
      ],
    });

    const reply =
      completion.choices[0]?.message?.content ??
      "Paumanhin, hindi ako nakabuo ng sagot. Pakisubukan muli.";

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
      { error: "Hindi available ang katulong sa ngayon. Pakisubukan muli." },
      { status: 500 },
    );
  }
}
