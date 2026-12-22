import OpenAI from "openai";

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
export type ProviderName = "openrouter" | "openai" | "groq";

export type ChatProvider = {
  name: ProviderName;
  model: string;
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
};

export const IMAGE_MODEL_DEFAULTS: Record<ProviderName, string> = {
  openai: OPENAI_IMAGE_MODEL,
  openrouter: "google/gemini-2.5-flash-image",
  groq: "",
};

/**
 * Chat: OpenRouter muna (mas mura), OpenAI ang fallback, Groq sa huli.
 * Nasa huli ang Groq dahil limitado ang free tier (10 RPM / 100 RPD / 200K
 * tokens kada araw) — kapag maraming estudyante, maubos agad.
 */
const CHAT_ORDER: ProviderName[] = ["openrouter", "openai", "groq"];
/** Images: OpenAI muna (na-verify na), OpenRouter ang fallback. */
const IMAGE_ORDER: ProviderName[] = ["openai", "openrouter"];

const KEY_ENV: Record<ProviderName, string> = {
  openrouter: "OPENROUTER_API_KEY",
  openai: "OPENAI_API_KEY",
  groq: "GROQ_API_KEY",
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
};

function inputBudget(name: ProviderName): number {
  const override = Number(process.env.CHAT_INPUT_TOKEN_BUDGET);
  return override > 0 ? Math.floor(override) : DEFAULT_INPUT_BUDGET[name];
}

function key(name: ProviderName): string | null {
  const trimmed = process.env[KEY_ENV[name]]?.trim();
  return trimmed ? trimmed : null;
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
  for (const name of candidates("CHAT_PROVIDER", CHAT_ORDER)) {
    const apiKey = key(name);
    if (!apiKey) continue;

    if (name === "openrouter") {
      return {
        name,
        model: openRouterChatModel(),
        client: openRouterClient(apiKey),
        contextWindow: Number(process.env.OPENROUTER_CONTEXT_WINDOW) || 1_000_000,
        maxOutputTokens: Number(process.env.OPENROUTER_MAX_OUTPUT_TOKENS) || 8192,
        inputBudgetTokens: inputBudget(name),
        reportsCost: true,
      };
    }

    if (name === "groq") {
      return {
        name,
        model: process.env.GROQ_MODEL?.trim() || CHAT_MODEL_DEFAULTS.groq,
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
      client: getOpenAI(),
      contextWindow: 128_000,
      maxOutputTokens: 16_384,
      inputBudgetTokens: inputBudget(name),
      reportsCost: false,
    };
  }

  throw new Error(
    "No chat provider configured. Set OPENROUTER_API_KEY, OPENAI_API_KEY, or GROQ_API_KEY.",
  );
}

export function getImageProvider(): ImageProvider {
  for (const name of candidates("IMAGE_PROVIDER", IMAGE_ORDER)) {
    const apiKey = key(name);
    if (!apiKey) continue;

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

  throw new Error("No image provider configured. Set OPENAI_API_KEY or OPENROUTER_API_KEY.");
}
