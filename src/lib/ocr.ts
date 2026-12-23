import { OPENROUTER_DEFAULT_BASE_URL } from "@/lib/openrouter";
import { MAX_UPLOAD_BYTES } from "@/lib/file-kind";
import { cutAtBreak } from "@/lib/text-cut";

export { MAX_UPLOAD_BYTES as MAX_IMAGE_BYTES };
/** Sapat sa isang buong pahina ng libro; ang tawag ay max_tokens nito. */
export const MAX_OCR_OUTPUT_TOKENS = 2_048;
export const MAX_IMAGE_CHARS = 120_000;
/** Ang vision model na ginagamit para sa OCR; palitan ng env var kapag kailangan. */
export const DEFAULT_VISION_MODEL = "google/gemini-2.5-flash";

export type VisionProviderName = "openrouter" | "openai" | "groq";

/**
 * Hindi lang OpenRouter ang marunong magbasa ng larawan. Kung OpenAI o Groq ang
 * may key, iyon ang gagamitin — kung hindi, hindi gagana ang screenshot kahit
 * may gumaganang chat provider.
 */
const VISION_PROVIDERS: Record<
  VisionProviderName,
  { baseUrl: string; model: string; keyEnv: string; modelEnv: string }
> = {
  openrouter: {
    baseUrl: OPENROUTER_DEFAULT_BASE_URL,
    model: DEFAULT_VISION_MODEL,
    keyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_VISION_MODEL",
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    keyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_VISION_MODEL",
  },
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    model: "meta-llama/llama-4-scout-17b-16e-instruct",
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_VISION_MODEL",
  },
};

export const VISION_ORDER: VisionProviderName[] = ["openrouter", "openai", "groq"];

export type VisionProvider = { name: VisionProviderName; baseUrl: string; model: string; key: string };

/** `VISION_PROVIDER` ang may huling salita; kung wala, unang provider na may key. */
export function visionProvider(env: NodeJS.ProcessEnv = process.env): VisionProvider | null {
  const forced = env.VISION_PROVIDER?.trim().toLowerCase() as VisionProviderName | undefined;
  const order = forced && VISION_PROVIDERS[forced] ? [forced] : VISION_ORDER;

  for (const name of order) {
    const config = VISION_PROVIDERS[name];
    const key = env[config.keyEnv]?.trim();
    if (!key) continue;
    return {
      name,
      baseUrl: env[`${name.toUpperCase()}_VISION_BASE_URL`]?.trim() || config.baseUrl,
      model: env[config.modelEnv]?.trim() || config.model,
      key,
    };
  }

  return null;
}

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

/**
 * Hindi natin alam ang dimensyon ng larawan sa server, kaya base sa laki ng
 * file ang tantya ng input tokens. Sinusukat pa rin ang totoong gastos sa
 * settle, kaya tantya lang ito para sa hold.
 */
export function estimateVisionInputTokens(bytes: Uint8Array): number {
  return Math.min(4_000, 800 + Math.ceil(bytes.length / 600));
}

export function visionModel(): string {
  return visionProvider()?.model ?? DEFAULT_VISION_MODEL;
}

export function imageDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

type Completion = {
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number | null; completion_tokens?: number | null };
};

export type VisionUsage = { input: number; output: number };

/**
 * Text mula sa larawan (screenshot, litrato ng papel) gamit ang vision model.
 * Walang OCR engine sa loob ng app: isang maliit na modelo ang nagbabasa.
 * Kapag walang key sa kahit anong provider, malinaw ang sasabihin sa user.
 */
export async function extractImageText(
  bytes: Uint8Array,
  mime: string,
  fetchImpl: typeof fetch = fetch,
  options: { maxOutputTokens?: number } = {},
): Promise<{ text: string; truncated: boolean; usage: VisionUsage | null }> {
  const provider = visionProvider();
  if (!provider) throw new ImageTextError("unavailable");

  let response: Response;
  try {
    response = await fetchImpl(`${provider.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${provider.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0,
        max_tokens: options.maxOutputTokens ?? MAX_OCR_OUTPUT_TOKENS,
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
  const choice = body?.choices?.[0];
  const raw = choice?.message?.content ?? "";
  const text = raw.replace(/\u0000/g, "").replace(/\r\n?/g, "\n").trim();

  if (!text || text === NO_TEXT) throw new ImageTextError("unreadable");

  const truncated = choice?.finish_reason === "length" || text.length > MAX_IMAGE_CHARS;

  const usage: VisionUsage | null = body?.usage
    ? {
        input: body.usage.prompt_tokens ?? estimateVisionInputTokens(bytes),
        output: body.usage.completion_tokens ?? 0,
      }
    : null;

  return { text: truncated ? cutAtBreak(text, MAX_IMAGE_CHARS) : text, truncated, usage };
}
