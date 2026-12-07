import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getOpenAI, OPENAI_MODEL } from "@/lib/openai";

export const maxDuration = 60;

const imageSchema = z.object({
  angle: z.string().min(1).max(32),
  dataUrl: z
    .string()
    .startsWith("data:image/")
    .max(2_500_000, "Image is too large"),
});

const bodySchema = z.object({
  images: z.array(imageSchema).min(1).max(6),
});

const reportJsonSchema = {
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
          required: ["ingredient", "why"],
          properties: {
            ingredient: { type: "string" },
            why: { type: "string" },
          },
        },
      },
      morning_routine: { type: "array", items: { type: "string" } },
      evening_routine: { type: "array", items: { type: "string" } },
      disclaimer: { type: "string" },
    },
  },
};

const SYSTEM_PROMPT = `You are SkinSight AI, a careful cosmetic skin-analysis assistant.
You receive several photos of one person's face taken from different angles.

Rules:
- Describe only VISIBLE cosmetic skin characteristics (e.g. acne, redness, pores, texture, fine lines, dark spots, possible dryness/oiliness).
- Do NOT identify the person, infer identity, age, gender, ethnicity, or any sensitive attribute.
- Do NOT provide a medical diagnosis. Frame everything as a visual estimate with uncertainty.
- Be cautious and balanced; never alarm the user.
- Confidence is a number from 0 to 1.
- Recommend only generic skincare ingredients (not brand products), explain why each may help, and avoid stacking many strong actives at once.
- Include patch-testing guidance and advise seeing a dermatologist for persistent or severe concerns.
Return JSON that matches the provided schema exactly.`;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let parsed;
  try {
    parsed = bodySchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  let openai;
  try {
    openai = getOpenAI();
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 },
    );
  }

  const angleList = parsed.images.map((i) => i.angle).join(", ");
  const userContent = [
    {
      type: "text" as const,
      text: `Analyze the visible facial skin in these ${parsed.images.length} images (angles: ${angleList}). Produce the structured report.`,
    },
    ...parsed.images.map((img) => ({
      type: "image_url" as const,
      image_url: { url: img.dataUrl, detail: "low" as const },
    })),
  ];

  try {
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent as never },
      ],
      response_format: {
        type: "json_schema",
        json_schema: reportJsonSchema,
      },
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) throw new Error("Empty model response");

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
      { error: "Analysis failed. Please try again in a moment." },
      { status: 500 },
    );
  }
}
