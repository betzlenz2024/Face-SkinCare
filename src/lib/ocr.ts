import { OPENROUTER_DEFAULT_BASE_URL } from "@/lib/openrouter";
import { MAX_UPLOAD_BYTES } from "@/lib/file-kind";
import { cutAtBreak } from "@/lib/text-cut";

export { MAX_UPLOAD_BYTES as MAX_IMAGE_BYTES };
/** ~5,000 characters — isang buong pahina; ang tawag ay max_tokens nito. */
export const MAX_OCR_OUTPUT_TOKENS = 1_536;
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
    // Groq's vision list: qwen3.8-27b (20 MB, 3 images, 2,048 tokens each).
    // Llama 4 Scout is still a text model pero hindi na tumatanggap ng larawan.
    model: "qwen/qwen3.8-27b",
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_VISION_MODEL",
  },
};

export const VISION_ORDER: VisionProviderName[] = ["openrouter", "openai", "groq"];

export type VisionProvider = {
  name: VisionProviderName;
  baseUrl: string;
  /** Ang model na gagamitin — env override kung mayroon, default kung wala. */
  model: string;
  /** Ang naka-verify na model, para may mahuhulugan kapag mali ang override. */
  defaultModel: string;
  key: string;
};

/** Lahat ng provider na may key, sa order ng pagsubok. */
export function visionProviders(env: NodeJS.ProcessEnv = process.env): VisionProvider[] {
  const forced = env.VISION_PROVIDER?.trim().toLowerCase() as VisionProviderName | undefined;
  const order = forced && VISION_PROVIDERS[forced] ? [forced] : VISION_ORDER;

  return order.flatMap((name) => {
    const config = VISION_PROVIDERS[name];
    const key = env[config.keyEnv]?.trim();
    if (!key) return [];
    return [
      {
        name,
        baseUrl: env[`${name.toUpperCase()}_VISION_BASE_URL`]?.trim() || config.baseUrl,
        model: env[config.modelEnv]?.trim() || config.model,
        defaultModel: config.model,
        key,
      },
    ];
  });
}

/** `VISION_PROVIDER` ang may huling salita; kung wala, unang provider na may key. */
export function visionProvider(env: NodeJS.ProcessEnv = process.env): VisionProvider | null {
  return visionProviders(env)[0] ?? null;
}

const NO_TEXT = "NO_TEXT";

/**
 * Dalawa ang kailangan ng estudyante: ang mismong salita sa larawan, at ang
 * sinasabi ng larawan — kulay, ayos, litrato, ano ang gamit nito. Kung text
 * lang ang hihingin, hindi masasagot ang "ano ibig sabihin ng nasa imahe?".
 */
const PROMPT = `Read this image for a student who cannot open it.

First, transcribe every piece of text you can see, in reading order, keeping the
line breaks. Do not translate it and do not summarise it away.

Then, on a new line, describe the image itself: what it is (poster, screenshot,
photo, chart, handwritten page), the layout and main elements, the colours, and
what the whole thing means or is used for. Be specific and brief.

Add nothing that is not visible. If the image is blank or unreadable, reply with
${NO_TEXT} and nothing else.`;

export type ImageTextFailure =
  | "no_key"
  | "auth"
  | "model"
  | "quota"
  | "rate_limit"
  | "upstream"
  | "network"
  | "unavailable"
  | "unreadable";

/** Bakit nabigo ang provider — para may masabi ang log, hindi lang "unavailable". */
export function classifyStatus(status: number): ImageTextFailure {
  if (status === 401 || status === 403) return "auth";
  if (status === 402) return "quota";
  if (status === 429) return "rate_limit";
  if (status === 400 || status === 404 || status === 422) return "model";
  return "upstream";
}

export class ImageTextError extends Error {
  constructor(
    readonly reason: ImageTextFailure,
    /** Sino ang sumagot at ano ang sinabi — para sa log, hindi sa user. */
    readonly detail?: string,
  ) {
    super(detail ? `${reason}: ${detail}` : reason);
    this.name = "ImageTextError";
  }
}

/** Ang prompt mismo ay ~90 tokens; bahagi ng hold. */
const PROMPT_TOKENS = 100;

/**
 * Tantya ng input tokens para sa hold. Sinusukat pa rin ang totoong gastos sa
 * settle, kaya hindi ito ang sisingilin.
 *
 * Groq: 2,048 tokens kada larawan, anuman ang laki (nakasaad sa docs). Sa
 * ibang provider, base sa laki ng file dahil hindi natin alam ang dimensyon.
 */
export function estimateVisionInputTokens(bytes: Uint8Array, provider?: VisionProviderName): number {
  if (provider === "groq") return 2_048 + PROMPT_TOKENS;
  return Math.min(4_000, 800 + Math.ceil(bytes.length / 600)) + PROMPT_TOKENS;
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
  const providers = visionProviders();
  if (!providers.length) {
    throw new ImageTextError("no_key", "wala sa OPENROUTER_API_KEY, OPENAI_API_KEY, GROQ_API_KEY");
  }

  const failures: { reason: ImageTextFailure; text: string }[] = [];

  for (const provider of providers) {
    // Naka-pin na lumang model sa env? Subukan din ang naka-verify na default.
    const models =
      provider.model === provider.defaultModel
        ? [provider.model]
        : [provider.model, provider.defaultModel];

    for (const model of models) {
      try {
        return await readWithProvider({ ...provider, model }, bytes, mime, fetchImpl, options);
      } catch (error) {
        // Walang text sa larawan: sagot iyon, hindi pagkabigo ng provider —
        // pareho lang ang isasabi ng ibang provider.
        if (error instanceof ImageTextError && error.reason === "unreadable") throw error;

        failures.push({
          reason: error instanceof ImageTextError ? error.reason : "network",
          text:
            error instanceof ImageTextError
              ? `${provider.name}/${model}: ${error.message}`
              : `${provider.name}: ${String(error)}`,
        });

        // Iba ang model, pareho pa rin ang key: sa maling model lang may
        // saysay ang pagsubok ng pangalawa.
        if (!(error instanceof ImageTextError) || error.reason !== "model") break;
      }
    }
  }

  // Kapag iisa lang ang dahilan, iyon ang isasabi — mas madaling ayusin kaysa
  // sa pangkalahatang "unavailable".
  const reasons = new Set(failures.map((failure) => failure.reason));
  throw new ImageTextError(
    reasons.size === 1 ? [...reasons][0] : "unavailable",
    failures.map((failure) => failure.text).join(" | "),
  );
}

async function readWithProvider(
  provider: VisionProvider,
  bytes: Uint8Array,
  mime: string,
  fetchImpl: typeof fetch,
  options: { maxOutputTokens?: number },
): Promise<{ text: string; truncated: boolean; usage: VisionUsage | null }> {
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
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ImageTextError(
      "network",
      timedOut ? `${provider.name}: timeout 45sa` : `${provider.name}: ${(error as Error).message}`,
    );
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new ImageTextError(classifyStatus(response.status), `${provider.name} ${response.status} ${body.slice(0, 200)}`);
  }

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
