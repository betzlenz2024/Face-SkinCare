import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadEntitlement } from "@/lib/plans";
import { getChatProvider } from "@/lib/providers";
import { OPENROUTER_ROUTING } from "@/lib/openrouter";
import { NOTE_MAX_TOKENS, NOTE_PROMPT, READ_BATCH_CHUNKS } from "@/lib/full-read";
import { estimateTokens } from "@/lib/tokens";

export const runtime = "nodejs";
export const maxDuration = 60;

type ReserveResult = { ok: boolean; reason?: string; usage_id?: string };

type ChunkRow = {
  id: string;
  idx: number;
  page_from: number;
  page_to: number;
  content: string;
  note: string | null;
};

/**
 * Isang batch kada tawag: hinahati ang mahabang file sa 60s na piraso para
 * hindi maputol ng function limit. Sinisingil ang bawat batch sa totoong
 * natuklasang tokens, kaya walang libreng pagbasa.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
  const entitlement = await loadEntitlement(admin, user.id);
  if (!entitlement.flags.pdf) {
    return NextResponse.json(
      {
        error: "File analysis is not part of your plan.",
        message: "Ang pagsusuri ng file ay hindi kasama sa plan mo.",
        code: "upgrade_required",
      },
      { status: 403 },
    );
  }

  const { data: document } = await admin
    .from("chat_documents")
    .select("id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!document) {
    return NextResponse.json({ error: "not_found", message: "Wala ang file na iyon." }, { status: 404 });
  }

  const { data: rows } = await admin
    .from("chat_document_chunks")
    .select("id, idx, page_from, page_to, content, note")
    .eq("document_id", id)
    .order("idx", { ascending: true });

  const chunks = (rows ?? []) as ChunkRow[];
  const total = chunks.length;
  if (!total) {
    return NextResponse.json(
      { error: "no_chunks", message: "Walang nabasang pahina sa file na iyon." },
      { status: 409 },
    );
  }

  const pending = chunks.filter((chunk) => !chunk.note);
  if (!pending.length) {
    return NextResponse.json({ done: true, processed: 0, remaining: 0, total });
  }

  const provider = getChatProvider();
  const { data: rate } = await admin
    .from("model_rates")
    .select("id")
    .eq("provider", provider.name)
    .eq("model", provider.model)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!rate) {
    return NextResponse.json(
      { error: "unavailable", message: "Hindi pa naka-configure ang katulong sa ngayon." },
      { status: 503 },
    );
  }

  const batch = pending.slice(0, READ_BATCH_CHUNKS);
  const promptTokens = estimateTokens(NOTE_PROMPT);

  await admin.rpc("reap_stale_reservations", { p_user_id: user.id });

  const reservation = (
    await admin.rpc("reserve_credits", {
      p_user_id: user.id,
      p_rate_id: rate.id,
      p_input_tokens: batch.reduce((sum, chunk) => sum + estimateTokens(chunk.content) + promptTokens, 0),
      p_max_output_tokens: NOTE_MAX_TOKENS * batch.length,
      p_idempotency_key: randomUUID(),
    })
  ).data as ReserveResult | null;

  if (!reservation?.ok) {
    const insufficient = reservation?.reason === "insufficient_credits";
    return NextResponse.json(
      {
        error: insufficient ? "Kulang ang credits mo para basahin ang buong file." : "Hindi tumatanggap ng request ngayon.",
        message: insufficient
          ? "Kulang ang credits mo para basahin ang buong file. Mag-upgrade ng plan o magtanong lang tungkol sa isang bahagi."
          : "Hindi tumatanggap ng request ang katulong sa ngayon.",
        code: insufficient ? "insufficient_credits" : "unavailable",
      },
      { status: insufficient ? 402 : 503 },
    );
  }

  let inputTokens = 0;
  let outputTokens = 0;
  let processed = 0;

  for (const chunk of batch) {
    try {
      const completion = await provider.client.chat.completions.create({
        model: provider.model,
        temperature: 0,
        max_tokens: NOTE_MAX_TOKENS,
        messages: [
          { role: "system", content: NOTE_PROMPT },
          { role: "user", content: chunk.content },
        ],
        ...(provider.name === "openrouter" ? { provider: OPENROUTER_ROUTING } : {}),
      });

      inputTokens += completion.usage?.prompt_tokens ?? estimateTokens(chunk.content) + promptTokens;
      outputTokens += completion.usage?.completion_tokens ?? 0;

      const note = completion.choices?.[0]?.message?.content?.trim();
      if (!note) continue;

      const { error: saveError } = await admin
        .from("chat_document_chunks")
        .update({ note, noted_at: new Date().toISOString() })
        .eq("id", chunk.id);
      if (saveError) {
        console.error("note save error:", saveError);
        break;
      }
      processed += 1;
    } catch (error) {
      console.error("full read call failed:", error);
      break;
    }
  }

  await admin.rpc("settle_credits", {
    p_usage_id: reservation.usage_id,
    p_actual_input_tokens: inputTokens,
    p_actual_output_tokens: outputTokens,
    p_provider_request_id: null,
    p_reasoning_tokens: 0,
  });

  const remaining = Math.max(0, pending.length - processed);

  return NextResponse.json({
    done: remaining === 0,
    processed,
    remaining,
    total,
    notes: total - remaining,
  });
}
