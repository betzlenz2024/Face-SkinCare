import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";
import { normalizeLanguage } from "@/lib/language";
import { getLanguage } from "@/lib/language-server";
import { CANONICAL_CHARACTERISTICS } from "@/lib/skin-terms";
import { reportDigest } from "@/lib/report-digest";
import type { SkinReportData } from "@/lib/types";

export const maxDuration = 60;

const imageSchema = z.object({
  angle: z.enum(["front", "left", "right", "upper", "lower"]),
  dataUrl: z
    .string()
    .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i)
    .max(2_500_000, "Masyadong malaki ang larawan"),
});

const bodySchema = z.object({
  images: z.array(imageSchema).min(1).max(6),
  language: z.enum(["en", "fil"]).optional(),
});

/**
 * Structured na routine. Nullable ang ingredient at frequency dahil required
 * lahat ng property sa strict mode — hindi puwedeng basta iwanan.
 */
export const routineStepJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["step", "product", "ingredient", "frequency"],
  properties: {
    step: { type: "string" },
    product: { type: "string" },
    ingredient: { type: ["string", "null"] },
    frequency: { type: ["string", "null"] },
  },
};

function buildReportSchema(routineItem: object) {
  return {
  name: "skin_report",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "overall_summary",
      "skin_type_guess",
      "areas",
      "characteristics",
      "recommendations",
      "morning_routine",
      "evening_routine",
      "disclaimer",
    ],
    properties: {
      overall_summary: { type: "string" },
      skin_type_guess: { type: "string" },
      areas: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["area", "observations"],
          properties: {
            area: { type: "string" },
            observations: { type: "array", items: { type: "string" } },
          },
        },
      },
      characteristics: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "severity", "confidence"],
          properties: {
            name: { type: "string" },
            severity: {
              type: "string",
              enum: ["none", "mild", "moderate", "noticeable"],
            },
            confidence: { type: "number" },
          },
        },
      },
      recommendations: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["ingredient", "why", "for"],
          properties: {
            ingredient: { type: "string" },
            why: { type: "string" },
            for: { type: "string", enum: [...CANONICAL_CHARACTERISTICS] },
          },
        },
      },
      morning_routine: { type: "array", items: routineItem },
      evening_routine: { type: "array", items: routineItem },
      disclaimer: { type: "string" },
      },
    },
  };
}

export const reportJsonSchema = buildReportSchema(routineStepJsonSchema);

/**
 * Kung tanggihan ng API ang structured routine (hindi natin kayang subukan
 * dito), huwag hayaang mabigo ang buong scan. Bumabalik sa dating string[]
 * — normalizeRoutine() ay tumatanggap pa rin no'n.
 */
export const legacyReportJsonSchema = buildReportSchema({ type: "string" });

function systemPrompt(language: "en" | "fil") {
  const responseLanguage = language === "en" ? "natural, clear English" : "natural at malinaw na Filipino";
  return `You are SkinSight AI by Bebet, a careful assistant that reviews visible cosmetic skin characteristics from several face images of the same person, taken from different angles.\n\nRules:\n- Write ALL user-visible text in ${responseLanguage}, including summaries, observations, recommendations, routine steps, and disclaimers. Keep ingredient names and technical terms in their standard spelling when clearer.\n- Describe only visible cosmetic skin characteristics (such as acne, redness, pores, texture, fine lines, dark spots, and possible dryness or oiliness).\n- For the \"name\" field of each characteristic, use exactly one of these keys, lowercase and untranslated: acne, redness, dark_spots, pores, texture, fine_lines, oiliness, dryness, uneven_tone, sensitivity. They are machine identifiers that the app translates for display. Every other string still follows the language rule.\n- Do not identify the person or infer identity, age, gender, ethnicity, or sensitive traits.\n- Do not give medical diagnoses. Present all observations as uncertain visual estimates.\n- Be careful and balanced; do not alarm the user.\n- Confidence must be a number from 0 to 1.\n- Recommend only general skincare ingredients, not branded products; explain potential benefits and avoid combining many strong active ingredients.\n- For each recommendation, set the \"for\" field to the one detected characteristic key it targets. Never recommend an ingredient without a finding that supports it.\n- Choose the ingredient the evidence points to. Do not default to one all-purpose active in every report, and do not repeat the same ingredient list from one report to the next.\n- If two findings genuinely need different ingredients, recommend different ones. If one ingredient serves several findings, say so instead of inventing a second ingredient.\n- Skip ingredients that the user's allergy list rules out, and mention when a lower-strength option is safer to start with.
- Build the routine as structured steps. "step" is the action (cleanse, treat, moisturize, protect). "product" is the type of product, never a brand (e.g. gentle gel cleanser, 5% niacinamide serum, mineral SPF 50). "ingredient" is the key active or null. "frequency" says how often, e.g. twice daily, every other night, 2x per week — strong actives must start slowly and say so here.
- Keep each routine realistic for a beginner: at most 4 steps in the morning and 4 in the evening. Always include sun protection in the morning when the routine has any exfoliating or brightening active.
- The user may have listed their own skin type and concerns. Use that as context, but the images decide what the report says. If they disagree, trust the images and note the difference gently.
- If a previous report is provided, compare against it. State what changed only when the images support it. Never invent progress.\n- Include patch-testing guidance and suggest seeing a dermatologist for persistent or severe concerns.\n- Return JSON that exactly follows the provided schema. Keep field names and enum values exactly as specified; write every user-facing string value in ${responseLanguage}.`;
}

export async function POST(request: Request) {
  const savedLanguage = await getLanguage();
  const savedEnglish = savedLanguage === "en";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: savedEnglish ? "You are not authorized to access this." : "Hindi awtorisado ang pag-access" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: savedEnglish ? "The request is invalid." : "Hindi wastong laman ng kahilingan" }, { status: 400 });
  }

  const language = normalizeLanguage(parsed.language ?? savedLanguage);
  const english = language === "en";

  const encodedImageBytes = parsed.images.reduce((total, image) => total + image.dataUrl.length, 0);
  if (encodedImageBytes > 8_000_000) {
    return NextResponse.json({ error: english ? "The combined image size is too large." : "Masyadong malaki ang kabuuang laki ng mga larawan" }, { status: 413 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("allergies, skin_type, concerns")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    console.error("analysis profile lookup error:", profileError);
    return NextResponse.json({ error: english ? "Your profile could not be loaded. Please try again." : "Hindi mabasa ang profile mo. Pakisubukan muli." }, { status: 500 });
  }

  let openai;
  try {
    openai = getOpenAI();
  } catch (error) {
    console.error("analysis model configuration error:", error);
    return NextResponse.json(
      { error: english ? "The AI analysis is not configured right now." : "Hindi pa naka-configure ang pagsusuri ng AI sa ngayon." },
      { status: 500 },
    );
  }

  const { data: claim, error: limitError } = await supabase.rpc("claim_skin_scan");
  if (limitError) {
    console.error("scan credit claim error:", limitError);
    return NextResponse.json(
      { error: english ? "Credits are not configured. Run the Supabase migration 0008_credits_and_orders.sql." : "Hindi pa naka-configure ang credits. Patakbuhin ang Supabase migration 0008_credits_and_orders.sql." },
      { status: 503 },
    );
  }

  const claimResult = claim as { ok?: boolean; reason?: string; balance?: number } | null;
  if (!claimResult?.ok) {
    if (claimResult?.reason === "no_credits") {
      return NextResponse.json(
        {
          error: english
            ? "You have no credits left. Buy a pack to keep scanning."
            : "Wala nang natitirang credits. Bumili ng pack para makapag-scan muli.",
          code: "no_credits",
          balance: 0,
        },
        { status: 402 },
      );
    }
    if (claimResult?.reason === "daily_limit") {
      return NextResponse.json(
        {
          error: english
            ? "You have reached the limit of 10 analyses in 24 hours. Try again later."
            : "Naabot mo na ang limit na 10 pagsusuri sa loob ng 24 oras. Subukan muli mamaya.",
          code: "daily_limit",
          balance: claimResult.balance ?? 0,
        },
        { status: 429 },
      );
    }
    return NextResponse.json(
      { error: english ? "Your scan could not be started. Please try again." : "Hindi masimulan ang scan mo. Pakisubukan muli." },
      { status: 429 },
    );
  }

  const angleList = parsed.images.map((i) => i.angle).join(", ");
  const allergyContext = profile?.allergies?.trim()
    ? `Nabanggit ng gumagamit ang mga allergy o sangkap na iniiwasan: ${profile.allergies.trim()}. HUWAG irekomenda ang mga sangkap na ito o mga sangkap na karaniwang kaugnay nito. Banggitin kung kailangang tiyakin sa label ng produkto ang buong ingredient list.`
    : "Walang nakatalang allergy sa profile. Huwag ipagpalagay na walang allergy ang gumagamit; paalalahanan siyang suriin ang ingredient list at mag-patch test.";
  const declared = [
    profile?.skin_type ? `skin type: ${profile.skin_type}` : null,
    Array.isArray(profile?.concerns) && profile.concerns.length ? `concerns: ${(profile.concerns as string[]).join(", ")}` : null,
  ].filter(Boolean) as string[];
  const declaredContext = declared.length
    ? english
      ? `The user listed these themselves: ${declared.join("; ")}. Treat that as context only — the images decide what the report says.`
      : `Sariling sinabi ng user: ${declared.join("; ")}. Konteksto lang iyon — ang mga larawan pa rin ang masusunod.`
    : "";

  const { data: previousReport } = await supabase
    .from("reports")
    .select("data, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const previousDigest = previousReport?.data
    ? reportDigest(previousReport.data as SkinReportData)
    : "";
  const previousDate = previousReport?.created_at
    ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date(previousReport.created_at))
    : "";
  const previousContext = previousDigest
    ? english
      ? `Previous report (${previousDate}), for comparison:\n${previousDigest}`
      : `Dating ulat (${previousDate}), para ikumpara:\n${previousDigest}`
    : "";

  const userContent = [
    {
      type: "text" as const,
      text: english
        ? `Analyze the visible facial skin in these ${parsed.images.length} images (angles: ${angleList}). Create an organized report and write all user-visible text in clear English. ${allergyContext} ${declaredContext} ${previousContext}`
        : `Suriin ang nakikitang balat ng mukha sa ${parsed.images.length} larawang ito (mga anggulo: ${angleList}). Gumawa ng organisadong ulat na ang lahat ng tekstong mababasa ng gumagamit ay nasa Filipino. ${allergyContext} ${declaredContext} ${previousContext}`,
    },
    ...parsed.images.map((img) => ({
      type: "image_url" as const,
      // "high" — sa "low" ay 512px lang, at hindi makikita ang pores/texture
      // na siyang hinahanap ng prompt. ~$0.0005 kada scan ang dagdag.
      image_url: { url: img.dataUrl, detail: "high" as const },
    })),
  ];

  try {
    const requestCompletion = (schema: typeof reportJsonSchema) =>
      openai.chat.completions.create({
        model: OPENAI_MODEL,
        temperature: 0.5,
        messages: [
          { role: "system", content: systemPrompt(language) },
          { role: "user", content: userContent as never },
        ],
        response_format: {
          type: "json_schema",
          json_schema: schema,
        },
      });

    let completion;
    try {
      completion = await requestCompletion(reportJsonSchema);
    } catch (schemaError) {
      // 400 lang — iyon ang "invalid schema". Ang 429/timeout ay hindi
      // dapat i-retry, kundi dodoble ang oras at lalampas sa maxDuration.
      const status = (schemaError as { status?: number })?.status;
      if (status !== 400) throw schemaError;
      console.error("structured routine schema rejected, retrying with string steps:", schemaError);
      completion = await requestCompletion(legacyReportJsonSchema);
    }

    const content = completion.choices[0]?.message?.content;
    if (!content) throw new Error(english ? "No analysis result was returned." : "Walang natanggap na resulta mula sa pagsusuri.");

    const report = JSON.parse(content);

    const { data: scan, error: scanError } = await supabase
      .from("scans")
      .insert({
        user_id: user.id,
        status: "completed",
        image_count: parsed.images.length,
      })
      .select("id")
      .single();

    if (scanError) throw scanError;

    const { data: savedReport, error: reportError } = await supabase
      .from("reports")
      .insert({
        scan_id: scan.id,
        user_id: user.id,
        summary: report.overall_summary ?? null,
        data: report,
        model: OPENAI_MODEL,
      })
      .select("id")
      .single();

    if (reportError) throw reportError;

    return NextResponse.json({
      scanId: scan.id,
      reportId: savedReport.id,
      report,
    });
  } catch (error) {
    console.error("analyze route error:", error);
    return NextResponse.json(
      { error: english ? "The analysis could not be completed. Please try again in a moment." : "Hindi nagtagumpay ang pagsusuri. Pakisubukan muli pagkalipas ng ilang sandali." },
      { status: 500 },
    );
  }
}
