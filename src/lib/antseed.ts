import OpenAI from "openai";

/**
 * Antseed: OpenAI-compatible gateway. Ang host ay hindi hinuhulaan — mali ang
 * default na host ay nangangahulugang ipinadala sa ibang server ang key at ang
 * pera, kaya kailangang tahasang itakda ang `ANTSEED_BASE_URL`.
 */
export const ANTSEED_DEFAULT_CHAT_MODEL = "deepseek-v4.1-flash";
export const ANTSEED_DEFAULT_IMAGE_MODEL = "gpt-image-2";

export function antseedBaseUrl(): string | null {
  const value = process.env.ANTSEED_BASE_URL?.trim();
  return value ? value.replace(/\/+$/, "") : null;
}

function isLoopback(value: string): boolean {
  try {
    const { hostname } = new URL(value);
    return ["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"].includes(hostname);
  } catch {
    return false;
  }
}

/**
 * Kailangan ng scheme: `api.antseed.com/v1` ay binabasa ng SDK bilang path.
 * Sa Vercel, ang loopback ay ang server mismo — hindi ang gateway ng may-ari,
 * kaya tiyak na `connection refused` ang sagot.
 */
export function antseedBaseUrlProblem(): string | null {
  const value = antseedBaseUrl();
  if (!value) return "ANTSEED_BASE_URL is not set";
  if (!/^https?:\/\/[^/\s]+/i.test(value)) {
    return `ANTSEED_BASE_URL must start with http:// or https:// (got ${value})`;
  }
  if (process.env.VERCEL && isLoopback(value)) {
    return `ANTSEED_BASE_URL points at ${value}, which this deployment cannot reach — that localhost is the server, not your machine. Expose the gateway on a public URL`;
  }
  return null;
}

export function antseedChatModel(): string {
  return process.env.ANTSEED_CHAT_MODEL?.trim() || ANTSEED_DEFAULT_CHAT_MODEL;
}

export function antseedImageModel(): string {
  return process.env.ANTSEED_IMAGE_MODEL?.trim() || ANTSEED_DEFAULT_IMAGE_MODEL;
}

export function getAntseed(apiKey: string): OpenAI {
  const problem = antseedBaseUrlProblem();
  if (problem) throw new Error(`${problem}. Add it to your environment to use Antseed.`);
  return new OpenAI({ apiKey, baseURL: antseedBaseUrl() as string });
}
