import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getImageProvider } from "@/lib/providers";
import { readCreditSummary } from "@/lib/credits";
import { loadEntitlement } from "@/lib/plans";

export const maxDuration = 120;

const bodySchema = z.object({
  prompt: z.string().trim().min(3).max(1000),
  size: z.enum(["1024x1024", "1024x1536", "1536x1024"]).default("1024x1024"),
  /** Stable para sa retry: parehong id, parehong reservation. */
  requestId: z.string().uuid().optional(),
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

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  let imageProvider;
  try {
    imageProvider = getImageProvider();
  } catch (error) {
    console.error("image model configuration error:", error);
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  const { data: paused } = await admin
    .from("platform_settings")
    .select("value")
    .eq("key", "ai_paused")
    .maybeSingle();
  if (paused?.value === true) {
    return NextResponse.json({ error: "ai paused", code: "ai_paused" }, { status: 503 });
  }

  const entitlement = await loadEntitlement(admin, user.id);
  const hd = entitlement.flags.image_quality === "hd";

  if (entitlement.flags.images_per_period !== null) {
    const { data: used, error: usedError } = await admin.rpc("images_used", { p_user_id: user.id });
    if (usedError) console.error("images_used error:", usedError);
    const count = typeof used === "number" ? used : 0;
    if (count >= entitlement.flags.images_per_period) {
      return NextResponse.json(
        {
          error: `Ang ${entitlement.planCode} plan ay may ${entitlement.flags.images_per_period} larawan lang. Mag-upgrade para makagawa pa.`,
          code: "image_limit_reached",
          limit: entitlement.flags.images_per_period,
        },
        { status: 403 },
      );
    }
  }

  const { data: rate } = await admin
    .from("model_rates")
    .select("id")
    .eq("kind", "image")
    .eq("provider", imageProvider.name)
    .eq("model", imageProvider.model)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!rate) {
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }

  await admin.rpc("grant_trial_for", { p_user_id: user.id });

  // Ang HD ay mas mahal sa provider, kaya dalawang yunit ang hinihold.
  // Pansamantala ito hanggang ma-verify ang totoong presyo ng HD.
  await admin.rpc("reap_stale_reservations", { p_user_id: user.id });

  const reservation = (
    await admin.rpc("reserve_image_credits", {
      p_user_id: user.id,
      p_rate_id: rate.id,
      p_images: hd ? 2 : 1,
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

  let providerCalled = false;
  try {
    providerCalled = true;
    const result = await imageProvider.client.images.generate({
      model: imageProvider.model,
      prompt: parsed.data.prompt,
      size: parsed.data.size,
      quality: hd ? "high" : "medium",
      n: 1,
    });

    const inline = result.data?.[0]?.b64_json;
    const remote = result.data?.[0]?.url;
    // May provider na base64 ang ibinabalik; may iba na signed URL lang.
    const bytes = inline
      ? Buffer.from(inline, "base64")
      : remote
        ? Buffer.from(await (await fetch(remote)).arrayBuffer())
        : null;
    if (!bytes) {
      throw new Error("no image returned");
    }

    const objectPath = `${user.id}/${randomUUID()}.png`;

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
      await admin.rpc("settle_credits", {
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
    // Kapag naipadala na sa provider, may gastos na — huwag ipagpalagay na
    // libre. Ang admin ang magre-reconcile.
    const status = (error as { status?: unknown } | null)?.status;
    const beforeCharge = typeof status === "number" && status >= 400 && status < 500 && status !== 429;
    if (providerCalled && !beforeCharge) {
      await admin.rpc("mark_usage_unknown", {
        p_usage_id: reservation.usage_id,
        p_reason: "image_error_after_call",
      });
    } else {
      await admin.rpc("release_credits", {
        p_usage_id: reservation.usage_id,
        p_reason: "provider_error",
      });
    }
    return NextResponse.json({ error: "image generation failed" }, { status: 500 });
  }
}
