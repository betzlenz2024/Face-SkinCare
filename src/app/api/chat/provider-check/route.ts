import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { providerReport } from "@/lib/providers";

export const runtime = "nodejs";

/**
 * Bakit "The AI assistant is not configured right now"? Walang tawag sa
 * provider at walang sekreto sa sagot — aling key ang nakita, anong provider at
 * modelo ang napili, at may rate row ba ito.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const report = providerReport();
  const admin = createAdminClient();

  let chatRate: { version: number; max_output_tokens: number } | null = null;
  let imageRate: { version: number } | null = null;

  if (admin) {
    if (report.chat) {
      const { data } = await admin
        .from("model_rates")
        .select("version, max_output_tokens")
        .eq("provider", report.chat.name)
        .eq("model", report.chat.model)
        .eq("kind", "text")
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();
      chatRate = data ?? null;
    }

    if (report.image) {
      const { data } = await admin
        .from("model_rates")
        .select("version")
        .eq("provider", report.image.name)
        .eq("model", report.image.model)
        .eq("kind", "image")
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();
      imageRate = data ?? null;
    }
  }

  return NextResponse.json({
    ...report,
    ok: report.ok && chatRate !== null,
    rates: { chat: chatRate, image: imageRate },
    hint: [
      report.missing.length === Object.keys(report.keys).length &&
        "Walang key kahit isa. Maglagay ng OPENROUTER_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, o ANTSEED_API_KEY.",
      report.antseed.problem,
      report.chat && chatRate === null &&
        `Walang text rate row para sa ${report.chat.name}/${report.chat.model}. Patakbuhin ang supabase/RUN_PENDING.sql (0046–0052), o itakda ang ANTSEED_CHAT_MODEL sa model na may row.`,
      report.image && imageRate === null &&
        `Walang image rate row para sa ${report.image.name}/${report.image.model}. Patakbuhin ang supabase/RUN_PENDING.sql (0052).`,
      !admin && "Walang service-role key, kaya hindi masuri ang rate rows.",
    ].filter(Boolean),
  });
}
