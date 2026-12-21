import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const bodySchema = z.object({
  planCode: z.enum(["basic", "plus", "pro"]),
});

/**
 * GoodDollar order. Naka-disable pa: kailangan ng natatanging deposit address
 * kada order para masigurong tama ang pagkakatali ng bayad. Kapag wala iyon,
 * hindi natin kayang sabihing "bayad na" — at ayaw nating magkunwari.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid plan" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("create_gooddollar_order", {
    p_plan_code: parsed.data.planCode,
  });

  if (error) {
    console.error("gooddollar order error:", error);
    return NextResponse.json({ error: "order failed" }, { status: 500 });
  }

  const result = data as { ok?: boolean; reason?: string } | null;

  if (result?.ok !== true) {
    const reason = result?.reason ?? "unavailable";
    const status = reason === "disabled" || reason === "no_deposit_address" || reason === "no_quote_source" ? 503 : 400;
    return NextResponse.json(
      {
        error:
          reason === "disabled"
            ? "GoodDollar payments are not available yet. Please use GCash."
            : "GoodDollar cannot be quoted right now. Please use GCash.",
        code: reason,
      },
      { status },
    );
  }

  return NextResponse.json(result);
}
