import OpenAI from "openai";

import {
  ANTSEED_DEFAULT_CHAT_MODEL,
  ANTSEED_DEFAULT_IMAGE_MODEL,
  antseedBaseUrl,
  antseedBaseUrlProblem,
  antseedChatModel,
  antseedImageModel,
  getAntseed,
} from "./antseed";
import { getOpenAI, OPENAI_IMAGE_MODEL, OPENAI_MODEL } from "./openai";
import {
  ALLOWED_OPENROUTER_MODELS,
  OPENROUTER_DEFAULT_BASE_URL,
  OPENROUTER_DEFAULT_MODEL,
} from "./openrouter";

/**
 * Kung anong key ang naka-set, iyon ang gagamitin — hindi kailangang ilagay
 * ang dalawa. Nasa code ang mga default na modelo; ang env var ang nag-o-override.
 */
export type ProviderName = "openrouter" | "openai" | "groq" | "antseed";

export type ChatProvider = {
  name: ProviderName;
  model: string;
  supportsImages: boolean;
  client: OpenAI;
  contextWindow: number;
  maxOutputTokens: number;
  inputBudgetTokens: number;
  reportsCost: boolean;
};

export type ImageProvider = {
  name: ProviderName;
  model: string;
  client: OpenAI;
};

export const CHAT_MODEL_DEFAULTS: Record<ProviderName, string> = {
  openrouter: OPENROUTER_DEFAULT_MODEL,
  openai: OPENAI_MODEL,
  groq: "openai/gpt-oss-120b",
  antseed: ANTSEED_DEFAULT_CHAT_MODEL,
};

/** Explicit allowlist: unknown/custom gateways stay on the OCR-text path. */
export function supportsChatImages(name: ProviderName, model: string): boolean {
  if (name === "openrouter") return model === OPENROUTER_DEFAULT_MODEL;
  if (name === "openai") {
    return ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1", "gpt-4.1-nano"].includes(model);
  }
  return false;
}

export const IMAGE_MODEL_DEFAULTS: Record<ProviderName, string> = {
  openai: OPENAI_IMAGE_MODEL,
  openrouter: "google/gemini-2.5-flash-image",
  groq: "",
  antseed: ANTSEED_DEFAULT_IMAGE_MODEL,
};

/**
 * Chat: OpenRouter muna (mas mura), OpenAI ang fallback, Groq sa huli.
 * Nasa huli ang Groq dahil limitado ang free tier (10 RPM / 100 RPD / 200K
 * tokens kada araw) — kapag maraming estudyante, maubos agad.
 */
const CHAT_ORDER: ProviderName[] = ["openrouter", "openai", "groq", "antseed"];
/** Images: OpenAI muna (na-verify na), OpenRouter ang fallback. */
const IMAGE_ORDER: ProviderName[] = ["openai", "openrouter", "antseed"];

const KEY_ENV: Record<ProviderName, string> = {
  openrouter: "OPENROUTER_API_KEY",
  openai: "OPENAI_API_KEY",
  groq: "GROQ_API_KEY",
  antseed: "ANTSEED_API_KEY",
};

/**
 * Gaano karaming input token ang ipapadala kada request. Ang OpenRouter at
 * OpenAI ay may 1M/128k na context, kaya 64,000 ang sinusunod — hindi ang
 * kakayahan nila. Ang Groq free tier ay 8K tokens kada minuto (input + output),
 * kaya maliit lang ang budget doon.
 * `CHAT_INPUT_TOKEN_BUDGET` ang nag-o-override kapag iba ang plan.
 */
const DEFAULT_INPUT_BUDGET: Record<ProviderName, number> = {
  openrouter: 64_000,
  openai: 64_000,
  groq: 4_000,
  antseed: 64_000,
};

function inputBudget(name: ProviderName): number {
  const override = Number(process.env.CHAT_INPUT_TOKEN_BUDGET);
  return override > 0 ? Math.floor(override) : DEFAULT_INPUT_BUDGET[name];
}

function key(name: ProviderName): string | null {
  const trimmed = process.env[KEY_ENV[name]]?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Ang Antseed ay kailangan ng host, hindi lang key. Kung wala ang host,
 * ituturing na hindi naka-configure — hindi puwedeng maghula.
 */
/**
 * Bakit hindi magagamit ang provider? Ang dahilan ay isinasama sa error kapag
 * wala nang natira — doon lang ito kailangan, at doon lang ito nakikita.
 */
function usableKey(name: ProviderName): { apiKey: string } | { problem: string } {
  const apiKey = key(name);
  if (!apiKey) return { problem: `${KEY_ENV[name]} is not set` };
  if (name === "antseed") {
    const problem = antseedBaseUrlProblem();
    if (problem) return { problem };
  }
  return { apiKey };
}

export type ProviderCheck = {
  name: ProviderName;
  model: string;
  keyEnv: string;
  keySet: boolean;
};

/**
 * Bakit "not configured"? Isang tawag lang, walang network, walang sekreto:
 * aling provider ang napili, anong modelo, at anong error kung nabigo.
 */
export function providerReport() {
  const keys = Object.fromEntries(
    (Object.keys(KEY_ENV) as ProviderName[]).map((name) => [name, key(name) !== null]),
  ) as Record<ProviderName, boolean>;

  const missing = Object.entries(KEY_ENV)
    .filter(([name]) => !keys[name as ProviderName])
    .map(([, envName]) => envName);

  const antseedProblem = antseedBaseUrlProblem();

  let chat: ProviderCheck | null = null;
  let image: ProviderCheck | null = null;
  const errors: string[] = [];

  try {
    const resolved = getChatProvider();
    chat = { name: resolved.name, model: resolved.model, keyEnv: KEY_ENV[resolved.name], keySet: true };
  } catch (error) {
    errors.push(`chat: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    const resolved = getImageProvider();
    image = { name: resolved.name, model: resolved.model, keyEnv: KEY_ENV[resolved.name], keySet: true };
  } catch (error) {
    errors.push(`image: ${error instanceof Error ? error.message : String(error)}`);
  }

  return {
    ok: chat !== null,
    chat,
    image,
    keys,
    missing,
    antseed: {
      baseUrlSet: antseedBaseUrl() !== null,
      problem: keys.antseed ? antseedProblem : null,
    },
    error: errors.length > 0 ? errors.join(" | ") : null,
  };
}

/** `CHAT_PROVIDER`/`IMAGE_PROVIDER` ang may huling salita kapag naka-set. */
function candidates(envName: string, order: ProviderName[]): ProviderName[] {
  const forced = process.env[envName]?.trim().toLowerCase();
  if (!forced) return order;
  if (!order.includes(forced as ProviderName)) {
    throw new Error(`${envName} must be one of: ${order.join(", ")}`);
  }
  return [forced as ProviderName];
}

function openRouterChatModel(): string {
  const model = process.env.OPENROUTER_MODEL?.trim() || OPENROUTER_DEFAULT_MODEL;
  // Hindi tayo nagpapadala sa model na hindi pa na-verify ang presyo.
  if (!ALLOWED_OPENROUTER_MODELS.has(model)) {
    throw new Error(`OPENROUTER_MODEL is not in the verified allowlist: ${model}`);
  }
  return model;
}

function openRouterClient(apiKey: string): OpenAI {
  return new OpenAI({
    apiKey,
    baseURL: process.env.OPENROUTER_BASE_URL?.trim() || OPENROUTER_DEFAULT_BASE_URL,
    defaultHeaders: { "X-Title": "Student AI" },
  });
}

function groqClient(apiKey: string): OpenAI {
  return new OpenAI({
    apiKey,
    baseURL: process.env.GROQ_BASE_URL?.trim() || "https://api.groq.com/openai/v1",
  });
}

export function getChatProvider(): ChatProvider {
  const skipped: string[] = [];

  for (const name of candidates("CHAT_PROVIDER", CHAT_ORDER)) {
    const usable = usableKey(name);
    if ("problem" in usable) {
      skipped.push(`${name}: ${usable.problem}`);
      continue;
    }
    const apiKey = usable.apiKey;

    if (name === "openrouter") {
      const model = openRouterChatModel();
      return {
        name,
        model,
        supportsImages: supportsChatImages(name, model),
        client: openRouterClient(apiKey),
        contextWindow: Number(process.env.OPENROUTER_CONTEXT_WINDOW) || 1_000_000,
        maxOutputTokens: Number(process.env.OPENROUTER_MAX_OUTPUT_TOKENS) || 8192,
        inputBudgetTokens: inputBudget(name),
        reportsCost: true,
      };
    }

    if (name === "antseed") {
      const model = antseedChatModel();
      return {
        name,
        model,
        supportsImages: supportsChatImages(name, model),
        client: getAntseed(apiKey),
        contextWindow: Number(process.env.ANTSEED_CONTEXT_WINDOW) || 1_048_576,
        maxOutputTokens: Number(process.env.ANTSEED_MAX_OUTPUT_TOKENS) || 8192,
        inputBudgetTokens: inputBudget(name),
        reportsCost: false,
      };
    }

    if (name === "groq") {
      const model = process.env.GROQ_MODEL?.trim() || CHAT_MODEL_DEFAULTS.groq;
      return {
        name,
        model,
        supportsImages: supportsChatImages(name, model),
        client: groqClient(apiKey),
        contextWindow: 131_072,
        maxOutputTokens: 65_536,
        inputBudgetTokens: inputBudget(name),
        reportsCost: false,
      };
    }

    return {
      name,
      model: OPENAI_MODEL,
      supportsImages: supportsChatImages(name, OPENAI_MODEL),
      client: getOpenAI(),
      contextWindow: 128_000,
      maxOutputTokens: 16_384,
      inputBudgetTokens: inputBudget(name),
      reportsCost: false,
    };
  }

  throw new Error(
    "No chat provider configured. Set OPENROUTER_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, " +
      "or ANTSEED_API_KEY with ANTSEED_BASE_URL." +
      (skipped.length > 0 ? ` Skipped — ${skipped.join("; ")}.` : ""),
  );
}

export function getImageProvider(): ImageProvider {
  const skipped: string[] = [];

  for (const name of candidates("IMAGE_PROVIDER", IMAGE_ORDER)) {
    const usable = usableKey(name);
    if ("problem" in usable) {
      skipped.push(`${name}: ${usable.problem}`);
      continue;
    }
    const apiKey = usable.apiKey;

    if (name === "antseed") {
      return { name, model: antseedImageModel(), client: getAntseed(apiKey) };
    }

    if (name === "openrouter") {
      return {
        name,
        model: process.env.OPENROUTER_IMAGE_MODEL?.trim() || IMAGE_MODEL_DEFAULTS.openrouter,
        client: openRouterClient(apiKey),
      };
    }

    if (name === "openai") {
      return { name, model: OPENAI_IMAGE_MODEL, client: getOpenAI() };
    }
  }

  throw new Error(
    "No image provider configured. Set OPENAI_API_KEY, OPENROUTER_API_KEY, " +
      "or ANTSEED_API_KEY with ANTSEED_BASE_URL." +
      (skipped.length > 0 ? ` Skipped — ${skipped.join("; ")}.` : ""),
  );
}
