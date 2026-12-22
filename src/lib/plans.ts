import type { SupabaseClient } from "@supabase/supabase-js";

export type PlanCode = "trial" | "basic" | "plus" | "pro";

export type PlanFlags = {
  max_chars: number;
  max_input_tokens: number;
  max_output_tokens: number;
  daily_chat_limit: number | null;
  images_per_period: number | null;
  image_quality: "standard" | "hd";
  models: string[];
  pdf: boolean;
  report: boolean;
  reasoning: boolean;
};

export type Entitlement = {
  planCode: PlanCode;
  creditsTotal: number;
  pricePhpCentavos: number;
  expiresAt: string | null;
  isTrial: boolean;
  flags: PlanFlags;
};

/** Kapag hindi mabasa ang plan, ito ang ipapatupad — ang pinakamababa. */
export const TRIAL_FLAGS: PlanFlags = {
  max_chars: 32000,
  max_input_tokens: 65536,
  max_output_tokens: 8192,
  // Walang daily cap: ang credits ang hangganan, hindi ang oras.
  daily_chat_limit: null,
  images_per_period: 1,
  image_quality: "standard",
  models: ["basic"],
  // Kalakip na file sa lahat ng plan, kasama ang trial.
  pdf: true,
  report: true,
  reasoning: false,
};

const PLAN_CODES: PlanCode[] = ["trial", "basic", "plus", "pro"];

function positiveInt(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function optionalInt(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

export function normalizeFlags(raw: unknown): PlanFlags {
  const source = (raw ?? {}) as Record<string, unknown>;
  // Walang flags: ang pinakamababang plan ang gamit.
  if (Object.keys(source).length === 0) return { ...TRIAL_FLAGS };
  const quality = source.image_quality === "hd" ? "hd" : "standard";
  const models = Array.isArray(source.models)
    ? source.models.filter((m): m is string => typeof m === "string")
    : TRIAL_FLAGS.models;

  return {
    max_chars: positiveInt(source.max_chars, TRIAL_FLAGS.max_chars),
    max_input_tokens: positiveInt(source.max_input_tokens, TRIAL_FLAGS.max_input_tokens),
    max_output_tokens: positiveInt(source.max_output_tokens, TRIAL_FLAGS.max_output_tokens),
    daily_chat_limit: optionalInt(source.daily_chat_limit),
    images_per_period: optionalInt(source.images_per_period),
    image_quality: quality,
    models: models.length ? models : TRIAL_FLAGS.models,
    pdf: source.pdf === true,
    report: source.report === true,
    reasoning: source.reasoning === true,
  };
}

export function toEntitlement(raw: unknown): Entitlement {
  const source = (raw ?? {}) as Record<string, unknown>;
  const code = typeof source.plan_code === "string" ? source.plan_code : "";
  const planCode = (PLAN_CODES as string[]).includes(code) ? (code as PlanCode) : "trial";

  return {
    planCode,
    creditsTotal: positiveInt(source.credits_total, 0),
    pricePhpCentavos: positiveInt(source.price_php_centavos, 0),
    expiresAt: typeof source.expires_at === "string" ? source.expires_at : null,
    isTrial: source.is_trial === true,
    flags: normalizeFlags(source.flags),
  };
}

/**
 * Binabasa ang plan sa server gamit ang service role. Fail closed: kapag
 * walang admin client o nag-error ang RPC, trial limits ang ipapatupad.
 */
export async function loadEntitlement(
  admin: SupabaseClient | null,
  userId: string,
): Promise<Entitlement> {
  if (!admin) return toEntitlement({ plan_code: "trial", is_trial: true, flags: TRIAL_FLAGS });

  const { data, error } = await admin.rpc("effective_plan", { p_user_id: userId });
  if (error || !data) {
    console.error("effective_plan error:", error);
    return toEntitlement({ plan_code: "trial", is_trial: true, flags: TRIAL_FLAGS });
  }
  return toEntitlement(data);
}
