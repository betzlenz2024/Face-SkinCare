import { OPENROUTER_DEFAULT_BASE_URL } from "@/lib/openrouter";
import { cutAtBreak } from "@/lib/text-cut";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Pareho sa PDF: 120k characters ≈ 37k tokens, lampas na sa pinakamaliit na plan. */
export const MAX_IMAGE_CHARS = 120_000;
/** Ang vision model na ginagamit para sa OCR; palitan ng env var kapag kailangan. */
export const DEFAULT_VISION_MODEL = "google/gemini-2.5-flash";

const NO_TEXT = "NO_TEXT";

/**
 * Ang modelo ay nag-e-extract lang, hindi naglalarawan. Kung magdesisyon itong
 * magbuod, mawawala ang detalye ng screenshot — iyon ang buong punto.
 */
const PROMPT = `Extract every piece of text visible in this image, exactly as written.
Keep the line breaks and the order of the lines. Do not describe the image, do
not translate, do not summarise, do not add anything of your own.
If the image has no readable text at all, reply with ${NO_TEXT} and nothing else.`;

export type ImageTextFailure = "unavailable" | "unreadable";

export class ImageTextError extends Error {
  constructor(readonly reason: ImageTextFailure) {
    super(reason);
    this.name = "ImageTextError";
  }
}

export function visionModel(): string {
  return process.env.OPENROUTER_VISION_MODEL?.trim() || DEFAULT_VISION_MODEL;
}

export function imageDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

type Completion = {
  choices?: { message?: { content?: string | null } }[];
};

/**
 * Text mula sa larawan (screenshot, litrato ng papel) gamit ang vision model.
 * Walang OCR engine sa loob ng app: isang maliit na modelo ang nagbabasa, kaya
 * kailangan ng OpenRouter key. Kapag wala ito, malinaw ang sasabihin sa user.
 */
export async function extractImageText(
  bytes: Uint8Array,
  mime: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string; truncated: boolean }> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) throw new ImageTextError("unavailable");

  let response: Response;
  try {
    response = await fetchImpl(`${OPENROUTER_DEFAULT_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: visionModel(),
        temperature: 0,
        max_tokens: 4096,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PROMPT },
              { type: "image_url", image_url: { url: imageDataUrl(bytes, mime) } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new ImageTextError("unavailable");
  }

  if (!response.ok) throw new ImageTextError("unavailable");

  const body = (await response.json().catch(() => null)) as Completion | null;
  const raw = body?.choices?.[0]?.message?.content ?? "";
  const text = raw.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").trim();

  if (!text || text === NO_TEXT) throw new ImageTextError("unreadable");

  const truncated = text.length > MAX_IMAGE_CHARS;
  return { text: truncated ? cutAtBreak(text, MAX_IMAGE_CHARS) : text, truncated };
}
