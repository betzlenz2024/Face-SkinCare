import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";
import { normalizeLanguage } from "@/lib/language";
import { getLanguage } from "@/lib/language-server";
import { CANONICAL_CHARACTERISTICS } from "@/lib/skin-terms";
import { reportDigest } from "@/lib/report-digest";
import type { SkinReportData } from "@/lib/types";
import { clampConfidence, hasAllScanAngles, MIN_REPORT_CONFIDENCE, qualityFailure, REQUIRED_SCAN_ANGLES } from "@/lib/scan-quality";

export const maxDuration = 60;

const imageSchema = z.object({
  angle: z.enum(["front", "left", "right", "upper", "lower"]),
  dataUrl: z
    .string()
    .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i)
    .max(2_500_000, "Masyadong malaki ang larawan"),
  quality: z.object({
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    brightness: z.number().finite(),
    contrast: z.number().finite(),
    sharpness: z.number().finite(),
  }),
});

const bodySchema = z.object({
  images: z.array(imageSchema).length(REQUIRED_SCAN_ANGLES.length),
  language: z.enum(["en", "fil"]).optional(),
}).superRefine((body, ctx) => {
  const angles = body.images.map((image) => image.angle);
  if (!hasAllScanAngles(angles)) ctx.addIssue({ code: "custom", path: ["images"], message: "All five scan angles are required." });
  body.images.forEach((image, index) => {
    if (qualityFailure(image.quality)) ctx.addIssue({ code: "custom", path: ["images", index, "quality"], message: "Image quality is insufficient." });
  });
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
      "scan_quality",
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
          required: ["name", "severity", "confidence", "visual_observation", "evidence_angles", "not_confirmable_from_images"],
          properties: {
            name: { type: "string", enum: [...CANONICAL_CHARACTERISTICS] },
            severity: {
              type: "string",
              enum: ["none", "mild", "moderate", "noticeable"],
            },
            confidence: { type: "number" },
            visual_observation: { type: "string" },
            evidence_angles: { type: "array", items: { type: "string", enum: [...REQUIRED_SCAN_ANGLES] } },
            not_confirmable_from_images: { type: "string" },
          },
        },
      },
      recommendations: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["ingredient", "why", "for", "usage", "safety"],
          properties: {
            ingredient: { type: "string" },
            why: { type: "string" },
            for: { type: "string", enum: [...CANONICAL_CHARACTERISTICS] },
            usage: { type: "string" },
            safety: { type: "string" },
          },
        },
      },
      morning_routine: { type: "array", items: routineItem },
      evening_routine: { type: "array", items: routineItem },
      disclaimer: { type: "string" },
      scan_quality: {
        type: "object",
        additionalProperties: false,
        required: ["overall_score", "retry_required", "angle_coverage"],
        properties: {
          overall_score: { type: "number" },
          retry_required: { type: "boolean" },
          angle_coverage: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["angle", "usable", "reason"],
              properties: {
                angle: { type: "string", enum: [...REQUIRED_SCAN_ANGLES] },
                usable: { type: "boolean" },
                reason: { type: "string" },
              },
            },
          },
        },
      },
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
  return `You are SkinSight AI by Bebet, a conservative visual skincare assistant reviewing exactly five images of the same person: front, left, right, upper, and lower.\n\nRules:\n- Write ALL user-visible text in ${responseLanguage}.\n- Analyze all five angles together. Do not treat the front image as representative of the whole face. Use angle_coverage to mark whether each required angle is usable and explain any limitation.\n- Check for visible acne/pimples (name acne), dark spots/hyperpigmentation (name dark_spots), wrinkles (name fine_lines), pores, and visible skin texture. Include other canonical keys only when clearly visible.\n- Only include a characteristic when clearly visible in at least one usable image. If absent, ambiguous, obscured, or suggested only by lighting, omit it rather than reporting it as mild. Do not use severity none as a placeholder.\n- For each characteristic, give a concise visual_observation, list evidence_angles, and state not_confirmable_from_images: what an image cannot establish, such as cause, infection, allergy, or a medical condition. Never diagnose acne, hyperpigmentation, rosacea, melasma, scarring, or any other disease.\n- Confidence is evidence confidence from 0 to 1, not severity. Findings below ${MIN_REPORT_CONFIDENCE} should be omitted.\n- Do not infer identity, age, gender, ethnicity, or sensitive traits.\n- Recommendations must be personalized: each must target a characteristic present in the report, explain the ingredient purpose in why, and include concrete usage and safety instructions. Recommend ingredients only, never brands. Prefer one or two evidence-supported ingredients over a generic list.\n- Introduce only ONE new active ingredient in the morning/evening routine. Keep cleanser, moisturizer, and sunscreen as supportive steps. If several concerns are visible, choose the single best-supported active and explain that other actives can be considered later.\n- Skip ingredients in the user's allergy list or commonly related ingredients, tell the user to check the full label, and avoid combining multiple strong actives. Include patch testing and slow introduction where appropriate.\n- Build a beginner routine with at most 4 steps morning and 4 evening. Include sun protection when brightening or exfoliating is recommended.\n- If image quality, coverage, lighting, occlusion, or evidence is insufficient, set retry_required true, mark affected angles unusable, provide no unsupported findings or active recommendations, and ask for another scan in the summary.\n- Clearly distinguish visual estimates from things images cannot confirm. Include a non-medical disclaimer.\n- User-declared skin type/concerns are context only; images decide findings. Previous reports are comparison context only; never invent change.\n- Return JSON exactly matching the schema. Keep canonical keys and enum values unchanged; every other string is in ${responseLanguage}.`;
}

function keepOneActiveRoutine(items: SkinReportData["morning_routine"], active: { value: string | null }): SkinReportData["morning_routine"] {
  return items.filter((item) => {
    if (typeof item === "string" || !item.ingredient?.trim()) return true;
    const ingredient = item.ingredient.trim().toLocaleLowerCase();
    if (!active.value) {
      active.value = ingredient;
      return true;
    }
    return ingredient === active.value;
  });
}

function finalizeReport(raw: SkinReportData) {
  const quality = raw.scan_quality;
  const coverage = Array.isArray(quality?.angle_coverage) ? quality.angle_coverage : [];
  const coveredAngles = new Set(coverage.filter((item) => item?.usable).map((item) => item?.angle));
  if (quality?.retry_required || (quality?.overall_score ?? 0) < 0.65 || !hasAllScanAngles([...coveredAngles])) return null;

  const characteristics = (raw.characteristics ?? []).filter((item) => {
    const confidence = clampConfidence(item.confidence);
    const evidence = Array.isArray(item.evidence_angles) ? item.evidence_angles : [];
    return item.severity !== "none" && confidence >= MIN_REPORT_CONFIDENCE && evidence.length > 0 && evidence.every((angle) => REQUIRED_SCAN_ANGLES.includes(angle as (typeof REQUIRED_SCAN_ANGLES)[number]));
  }).map((item) => ({ ...item, confidence: clampConfidence(item.confidence) }));

  const supported = new Set(characteristics.map((item) => item.name));
  const recommendations = (raw.recommendations ?? []).filter((item) =>
    supported.has(item.for ?? "") && (item.usage ?? "").trim().length > 0 && (item.safety ?? "").trim().length > 0,
  );
  const active = { value: null as string | null };
  return {
    ...raw,
    characteristics,
    recommendations,
    morning_routine: keepOneActiveRoutine(raw.morning_routine ?? [], active),
    evening_routine: keepOneActiveRoutine(raw.evening_routine ?? [], active),
  };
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
    return NextResponse.json(
      {
        error: savedEnglish
          ? "This scan is missing one of the five required angles or is not clear enough. Please capture the complete scan again."
          : "Kulang ang isa sa limang anggulo o hindi sapat ang linaw ng scan. Paki-capture ulit ang buong scan.",
        code: "rescan_required",
      },
      { status: 422 },
    );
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

    const report = finalizeReport(JSON.parse(content) as SkinReportData);
    if (!report) {
      return NextResponse.json(
        {
          error: english
            ? "The images did not provide enough clear evidence for a reliable analysis. Please capture another complete scan in even lighting."
            : "Hindi sapat ang malinaw na evidence sa mga larawan para maging reliable ang analysis. Paki-capture ulit ang buong scan sa pantay na ilaw.",
          code: "rescan_required",
        },
        { status: 422 },
      );
    }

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
