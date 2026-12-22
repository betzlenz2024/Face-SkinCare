import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CHAT_SEARCH_DAILY_LIMIT, startOfManilaDay } from "@/lib/chat-limit";
import { readCreditSummary } from "@/lib/credits";

export const dynamic = "force-dynamic";

function planPayload(raw: unknown) {
  const data = (raw ?? {}) as { plan_code?: string; flags?: Record<string, unknown> };
  const flags = (data.flags ?? {}) as Record<string, unknown>;
  if (!data.plan_code) return null;
  return {
    plan_code: data.plan_code,
    max_chars: Number(flags.max_chars) || 32000,
    max_input_tokens: Number(flags.max_input_tokens) || 4096,
    max_output_tokens: Number(flags.max_output_tokens) || 4096,
    report: flags.report === true,
    pdf: flags.pdf === true,
    image_quality: flags.image_quality === "hd" ? "hd" : "standard",
    daily_chat_limit: typeof flags.daily_chat_limit === "number" ? flags.daily_chat_limit : null,
    images_per_period: typeof flags.images_per_period === "number" ? flags.images_per_period : null,
  };
}

/** Para sa counter sa chat: credits na natitira at search quota ngayong araw. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const [summary, planRow, { count: searches, error: searchError }] = await Promise.all([
    readCreditSummary(supabase),
    supabase.rpc("my_plan"),
    supabase
      .from("search_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", startOfManilaDay()),
  ]);

  if (searchError) console.error("search quota lookup error:", searchError);

  return NextResponse.json({
    credits: summary
      ? {
          available: summary.available,
          plan_code: summary.plan_code,
          is_trial: summary.is_trial,
          expires_at: summary.expires_at,
        }
      : null,
    plan: planPayload(planRow?.data),
    searchLimit: CHAT_SEARCH_DAILY_LIMIT,
    searchRemaining: searchError ? 0 : Math.max(0, CHAT_SEARCH_DAILY_LIMIT - (searches ?? 0)),
  });
}
