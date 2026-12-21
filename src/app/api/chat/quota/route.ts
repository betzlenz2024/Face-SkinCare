import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CHAT_SEARCH_DAILY_LIMIT, startOfManilaDay } from "@/lib/chat-limit";
import { readCreditSummary } from "@/lib/credits";

export const dynamic = "force-dynamic";

/** Para sa counter sa chat: credits na natitira at search quota ngayong araw. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const [summary, { count: searches, error: searchError }] = await Promise.all([
    readCreditSummary(supabase),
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
    searchLimit: CHAT_SEARCH_DAILY_LIMIT,
    searchRemaining: searchError ? 0 : Math.max(0, CHAT_SEARCH_DAILY_LIMIT - (searches ?? 0)),
  });
}
