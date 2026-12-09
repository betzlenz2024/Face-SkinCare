import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";
import { analyzeWithOpenAI } from "@/lib/openai-skin-scoring";
import { analyzeWithPerfectCorp } from "@/lib/perfectcorp";
import { getSkinScoringProvider, type SkinScoringProvider } from "@/lib/skin-scoring-provider";
import { normalizeLanguage } from "@/lib/language";
import { getLanguage } from "@/lib/language-server";
import { CANONICAL_CHARACTERISTICS } from "@/lib/skin-terms";
import { reportDigest } from "@/lib/report-digest";
import { decodeScanImageDataUrl } from "@/lib/scan-image";
import type { SkinMetric, SkinReportData } from "@/lib/types";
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

function systemPrompt(language: "en" | "fil", provider: SkinScoringProvider) {
  const responseLanguage = language === "en" ? "natural, clear English" : "natural at malinaw na Filipino";
  const providerName = provider === "perfectcorp" ? "Perfect Corp" : "OpenAI";
  return `You are SkinSight AI by Bebet. ${providerName} has analyzed only the user's front-facing selfie and returned structured visual scores. You will receive those metrics, not the image. Treat supplied scores as the source of truth and do not invent or alter measurements. Scores from different providers are not calibrated to each other.

Rules:
- Write ALL user-visible text in ${responseLanguage}.
- Scores range from 1 to 100; lower scores indicate a more visible concern, while higher scores generally indicate a healthier-looking appearance. Explain them as visual estimates, never medical measurements.
- For the OpenAI provider, the skin_type metric is confidence in visible skin-type cues, not a skin-health score.
- Use the supplied metrics to explain likely visible concerns in everyday language. Map acne to acne, age_spot to dark_spots, wrinkle to fine_lines, pore to pores, and other supported metrics only to the closest canonical characteristic. Do not invent dryness, sensitivity, or a disease.
- For every characteristic, explain the relevant scores and their limits. evidence_angles must include front because the scoring provider analyzes only the front-facing image. Confidence means confidence in explaining the supplied metric, not medical certainty. Omit unsupported findings.
- Never diagnose acne, hyperpigmentation, rosacea, melasma, scarring, or any other disease. State what an image-based score cannot establish, such as cause or a medical condition.
- Do not infer identity, age, gender, ethnicity, or sensitive traits.
- Recommendations must target a concern supported by the metrics, explain the ingredient purpose, and include concrete usage and safety instructions. Recommend ingredients only, never brands. Prefer one or two evidence-supported ingredients over a generic list.
- Skip ingredients in the user's allergy list or commonly related ingredients, tell the user to check the full label, and avoid combining multiple strong actives. Include patch testing and slow introduction where appropriate.
- Build a beginner routine with at most 4 steps morning and 4 evening. Include sun protection when brightening or exfoliating is recommended.
- The five required scan images passed quality checks before this request. For scan_quality, report all five captured angles as usable, but do not claim the provider analyzed the side angles.
- Clearly distinguish visual estimates from things images cannot confirm. Include a non-medical disclaimer.
- User-declared skin type/concerns are context only; scoring-provider metrics decide findings. Previous reports are comparison context only; never invent change.
- Return JSON exactly matching the schema. Keep canonical keys and enum values unchanged; every other string is in ${responseLanguage}.`;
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
  return { ...raw, characteristics, recommendations };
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

  let scoringProvider: SkinScoringProvider;
  try {
    scoringProvider = getSkinScoringProvider();
  } catch (error) {
    console.error("skin scoring provider configuration error:", error);
    return NextResponse.json(
      { error: english ? "SKIN_SCORING_PROVIDER must be set to perfectcorp or openai." : "Itakda ang SKIN_SCORING_PROVIDER sa perfectcorp o openai." },
      { status: 503 },
    );
  }

  if (scoringProvider === "perfectcorp" && !process.env.PERFECT_CORP_API_KEY) {
    return NextResponse.json(
      { error: english ? "The Perfect Corp skin scoring API is not configured yet." : "Hindi pa naka-configure ang Perfect Corp skin scoring API." },
      { status: 503 },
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
      ? `The user listed these themselves: ${declared.join("; ")}. Treat that as context only — the selected scoring-provider metrics decide what the report says.`
      : `Sariling sinabi ng user: ${declared.join("; ")}. Konteksto lang iyon — ang metrics ng piniling scoring provider ang batayan ng report.`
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

  let skinMetrics: SkinMetric[];
  const frontImage = parsed.images.find((image) => image.angle === "front")!.dataUrl;
  try {
    skinMetrics = scoringProvider === "perfectcorp"
      ? await analyzeWithPerfectCorp(frontImage)
      : await analyzeWithOpenAI(frontImage, openai);
  } catch (error) {
    console.error(`${scoringProvider} skin analysis error:`, error);
    return NextResponse.json(
      { error: english ? "The selected skin scoring service could not complete this scan. Try a clear, front-facing photo in even lighting." : "Hindi natapos ng piniling skin scoring service ang scan. Subukan ang malinaw at diretso sa harap na larawan na pantay ang ilaw.", code: "skin_scoring_unavailable" },
      { status: 502 },
    );
  }

  const userContent = [
    {
      type: "text" as const,
      text: english
        ? `Explain these ${scoringProvider === "perfectcorp" ? "Perfect Corp" : "OpenAI"} visual skin scores in clear English. Create an organized report and recommendations using only the supplied metrics. Results: ${JSON.stringify(skinMetrics)}. Captured scan angles: ${angleList}. ${allergyContext} ${declaredContext} ${previousContext}`
        : `Ipaliwanag ang visual skin scores mula sa ${scoringProvider === "perfectcorp" ? "Perfect Corp" : "OpenAI"} sa malinaw na Filipino. Gumawa ng report at recommendations gamit lamang ang ibinigay na metrics. Results: ${JSON.stringify(skinMetrics)}. Mga nakuhang anggulo: ${angleList}. ${allergyContext} ${declaredContext} ${previousContext}`,
    },
  ];

  try {
    const requestCompletion = (schema: typeof reportJsonSchema) =>
      openai.chat.completions.create({
        model: OPENAI_MODEL,
        temperature: 0.5,
        messages: [
          { role: "system", content: systemPrompt(language, scoringProvider) },
          { role: "user", content: userContent as never },
        ],
        response_format: {
          type: "json_schema",
          json_schema: schema,
        },
      }, {
        timeout: 20_000,
        maxRetries: 0,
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

    const finalized = finalizeReport(JSON.parse(content) as SkinReportData);
    const report: SkinReportData | null = finalized ? { ...finalized, skin_scoring: { provider: scoringProvider, metrics: skinMetrics } } : null;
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

    let reportToSave = report;
    let referenceImagePath: string | undefined;
    if (scoringProvider === "openai") {
      try {
        const image = decodeScanImageDataUrl(frontImage);
        if (!image) throw new Error("Front scan image could not be decoded.");

        referenceImagePath = `${user.id}/${scan.id}/front.${image.extension}`;
        const { error: uploadError } = await supabase.storage
          .from("scan-images")
          .upload(referenceImagePath, image.bytes, {
            contentType: image.contentType,
            cacheControl: "3600",
            upsert: false,
          });
        if (uploadError) throw uploadError;

        reportToSave = {
          ...report,
          skin_scoring: {
            provider: "openai",
            metrics: skinMetrics,
            reference_image_path: referenceImagePath,
          },
        };
      } catch (error) {
        referenceImagePath = undefined;
        console.error("OpenAI reference photo storage error:", error);
      }
    }

    const { data: savedReport, error: reportError } = await supabase
      .from("reports")
      .insert({
        scan_id: scan.id,
        user_id: user.id,
        summary: reportToSave.overall_summary ?? null,
        data: reportToSave,
        model: `${OPENAI_MODEL}+${scoringProvider}-skin-analysis`,
      })
      .select("id")
      .single();

    if (reportError) {
      if (referenceImagePath) {
        const { error: cleanupError } = await supabase.storage.from("scan-images").remove([referenceImagePath]);
        if (cleanupError) console.error("OpenAI reference photo cleanup error:", cleanupError);
      }
      throw reportError;
    }

    return NextResponse.json({
      scanId: scan.id,
      reportId: savedReport.id,
      report: reportToSave,
    });
  } catch (error) {
    console.error("analyze route error:", error);
    return NextResponse.json(
      { error: english ? "The analysis could not be completed. Please try again in a moment." : "Hindi nagtagumpay ang pagsusuri. Pakisubukan muli pagkalipas ng ilang sandali." },
      { status: 500 },
    );
  }
}
