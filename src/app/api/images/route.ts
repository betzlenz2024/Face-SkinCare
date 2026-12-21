import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOpenAI, OPENAI_IMAGE_MODEL } from "@/lib/openai";
import { readCreditSummary } from "@/lib/credits";

export const maxDuration = 120;

const bodySchema = z.object({
  prompt: z.string().trim().min(3).max(1000),
  size: z.enum(["1024x1024", "1024x1536", "1536x1024"]).default("1024x1024"),
});

type ReserveResult = {
  ok: boolean;
  reason?: string;
  usage_id?: string;
  reserved_units?: number;
  required_units?: number;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid prompt" }, { status: 400 });
  }

  let openai;
  try {
    openai = getOpenAI();
  } catch (error) {
    console.error("image model configuration error:", error);
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  const { data: rate } = await supabase
    .from("model_rates")
    .select("id")
    .eq("kind", "image")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!rate) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  await supabase.rpc("claim_trial_credits");

  const reservation = (
    await supabase.rpc("reserve_image_credits", {
      p_user_id: user.id,
      p_rate_id: rate.id,
      p_images: 1,
      p_idempotency_key: randomUUID(),
    })
  ).data as ReserveResult | null;

  if (!reservation?.ok) {
    const reason = reservation?.reason ?? "unavailable";
    if (reason === "insufficient_credits") {
      return NextResponse.json(
        {
          error: "Kulang ang credits mo para sa isang larawan. Mag-upgrade ng plan.",
          code: "insufficient_credits",
          required: reservation?.required_units ?? null,
        },
        { status: 402 },
      );
    }
    if (reason === "too_many_in_flight") {
      return NextResponse.json({ error: "Wait for the other request to finish.", code: reason }, { status: 429 });
    }
    console.error("image reservation refused:", reason);
    return NextResponse.json({ error: "cannot accept requests right now" }, { status: 503 });
  }

  try {
    const result = await openai.images.generate({
      model: OPENAI_IMAGE_MODEL,
      prompt: parsed.data.prompt,
      size: parsed.data.size,
      n: 1,
    });

    const base64 = result.data?.[0]?.b64_json;
    if (!base64) {
      throw new Error("no image returned");
    }

    const admin = createAdminClient();
    if (!admin) throw new Error("service role missing");

    const objectPath = `${user.id}/${randomUUID()}.png`;
    const bytes = Buffer.from(base64, "base64");

    const { error: uploadError } = await admin.storage
      .from("generated-images")
      .upload(objectPath, bytes, { contentType: "image/png", upsert: false });

    if (uploadError) throw new Error(uploadError.message);

    const { error: assetError } = await admin.from("assets").insert({
      owner_user_id: user.id,
      kind: "generated_image",
      bucket: "generated-images",
      object_path: objectPath,
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });

    if (assetError) throw new Error(assetError.message);

    const billed = (
      await supabase.rpc("settle_credits", {
        p_usage_id: reservation.usage_id,
        p_actual_input_tokens: 0,
        p_actual_output_tokens: 0,
        p_provider_request_id: null,
      })
    ).data as { actual_units?: number } | null;

    const { data: signed } = await admin.storage
      .from("generated-images")
      .createSignedUrl(objectPath, 3600);

    const summary = await readCreditSummary(supabase);

    return NextResponse.json({
      url: signed?.signedUrl ?? null,
      credits: {
        charged: billed?.actual_units ?? null,
        available: summary?.available ?? null,
      },
    });
  } catch (error) {
    console.error("image route error:", error);
    await supabase.rpc("release_credits", {
      p_usage_id: reservation.usage_id,
      p_reason: "provider_error",
    });
    return NextResponse.json({ error: "image generation failed" }, { status: 500 });
  }
}
