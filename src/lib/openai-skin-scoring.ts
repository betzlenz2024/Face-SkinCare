import type OpenAI from "openai";
import { OPENAI_MODEL } from "@/lib/openai";
import type { SkinMetric } from "@/lib/types";
import { SKIN_METRIC_TYPES } from "@/lib/skin-scoring-provider";

const scoreSchema = {
  type: "object",
  additionalProperties: false,
  required: [...SKIN_METRIC_TYPES],
  properties: Object.fromEntries(SKIN_METRIC_TYPES.map((metric) => [metric, { type: "number" }])),
};

const scorerInstructions = `You are scoring the visible appearance of skin in a single front-facing selfie for a non-medical skincare app.
Return exactly one numeric score from 1 to 100 for every requested metric. For acne, age_spot, redness, pore, texture, wrinkle, oiliness, and moisture, lower means the visible concern is more prominent and higher means a healthier-looking appearance. These are approximate visual estimates, not clinical measurements or diagnoses. Do not infer identity, age, gender, or ethnicity. Do not infer a medical condition or the cause of any visible feature. For age_spot, score only visible dark spots/pigmentation, never the person's age. For moisture, score visible appearance only; a photo cannot establish actual skin hydration. For skin_type, the score means confidence that visible cues support a skin-type estimate, not skin health. If a metric is not clearly assessable from the image, return a neutral score near 50 rather than inventing evidence.`;

export async function analyzeWithOpenAI(imageDataUrl: string, client: OpenAI): Promise<SkinMetric[]> {
  const completion = await client.chat.completions.create(
    {
      model: OPENAI_MODEL,
      temperature: 0,
      messages: [
        { role: "system", content: scorerInstructions },
        {
          role: "user",
          content: [
            { type: "text", text: "Score this front-facing skin photo using the required metric keys." },
            { type: "image_url", image_url: { url: imageDataUrl, detail: "high" } },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "skin_metric_scores",
          strict: true,
          schema: scoreSchema,
        },
      },
    },
    { timeout: 25_000, maxRetries: 0 },
  );

  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("OpenAI did not return skin scores.");

  const scores = JSON.parse(content) as Record<string, unknown>;
  return SKIN_METRIC_TYPES.map((type) => {
    const score = scores[type];
    if (typeof score !== "number" || !Number.isFinite(score) || score < 1 || score > 100) {
      throw new Error(`OpenAI returned an invalid ${type} score.`);
    }
    return { type, ui_score: score, raw_score: score, mask_urls: [] };
  });
}
