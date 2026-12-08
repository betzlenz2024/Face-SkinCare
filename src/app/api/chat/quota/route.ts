import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { CHAT_SEARCH_DAILY_LIMIT, dailyChatLimit, startOfManilaDay } from "@/lib/chat-limit";
import { purchasedCredits } from "@/lib/chat-quota";

export const dynamic = "force-dynamic";

/** Para sa counter sa dock — limit, used, at remaining ngayong araw. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const [purchased, { count, error }, { count: searches, error: searchError }] = await Promise.all([
    purchasedCredits(supabase),
    supabase
      .from("chat_messages")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("role", "user")
      .gte("created_at", startOfManilaDay()),
    supabase
      .from("search_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", startOfManilaDay()),
  ]);

  if (error) console.error("chat quota lookup error:", error);
  if (searchError) console.error("search quota lookup error:", searchError);

  const limit = dailyChatLimit(purchased);
  const used = count ?? 0;
  const searchLimit = CHAT_SEARCH_DAILY_LIMIT;

  return NextResponse.json({
    limit,
    used,
    remaining: Math.max(0, limit - used),
    searchLimit,
    searchRemaining: searchError ? 0 : Math.max(0, searchLimit - (searches ?? 0)),
  });
}
