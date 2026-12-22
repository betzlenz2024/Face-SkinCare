import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getChatProvider, getImageProvider } from "@/lib/providers";

const KEYS = [
  "OPENAI_API_KEY",
  "OPENROUTER_API_KEY",
  "GROQ_API_KEY",
  "GROQ_MODEL",
  "OPENROUTER_MODEL",
  "CHAT_PROVIDER",
  "CHAT_INPUT_TOKEN_BUDGET",
  "IMAGE_PROVIDER",
];
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((name) => [name, process.env[name]]));
  for (const name of KEYS) delete process.env[name];
});

afterEach(() => {
  for (const name of KEYS) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

describe("chat provider", () => {
  it("OpenAI key lang ang naka-set", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    const provider = getChatProvider();
    expect(provider.name).toBe("openai");
    expect(provider.model).toBe("gpt-4o-mini");
    expect(provider.reportsCost).toBe(false);
  });

  it("OpenRouter key lang ang naka-set", () => {
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    const provider = getChatProvider();
    expect(provider.name).toBe("openrouter");
    expect(provider.model).toBe("deepseek/deepseek-v4.1-flash-1017");
    expect(provider.reportsCost).toBe(true);
  });

  it("OpenRouter muna kapag pareho ang key", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    expect(getChatProvider().name).toBe("openrouter");
  });

  it("CHAT_PROVIDER ang may huling salita", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    process.env.CHAT_PROVIDER = "openai";
    expect(getChatProvider().name).toBe("openai");
  });

  it("Groq key lang ang naka-set", () => {
    process.env.GROQ_API_KEY = "gsk-test";
    const provider = getChatProvider();
    expect(provider.name).toBe("groq");
    expect(provider.model).toBe("openai/gpt-oss-120b");
    expect(provider.reportsCost).toBe(false);
  });

  it("OpenAI muna kaysa Groq kapag pareho", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.GROQ_API_KEY = "gsk-test";
    expect(getChatProvider().name).toBe("openai");
  });

  it("CHAT_PROVIDER=groq pinipilit ang Groq", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.GROQ_API_KEY = "gsk-test";
    process.env.CHAT_PROVIDER = "groq";
    expect(getChatProvider().name).toBe("groq");
  });

  it("mas maliit ang input budget ng Groq kaysa sa iba", () => {
    process.env.GROQ_API_KEY = "gsk-test";
    expect(getChatProvider().inputBudgetTokens).toBe(4_000);
    delete process.env.GROQ_API_KEY;

    process.env.OPENAI_API_KEY = "sk-test";
    expect(getChatProvider().inputBudgetTokens).toBe(64_000);
  });

  it("CHAT_INPUT_TOKEN_BUDGET ang nag-o-override", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.CHAT_INPUT_TOKEN_BUDGET = "12345";
    expect(getChatProvider().inputBudgetTokens).toBe(12_345);
  });

  it("hindi tinatanggap ang model na wala sa allowlist", () => {
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    process.env.OPENROUTER_MODEL = "some/unverified-model";
    expect(() => getChatProvider()).toThrow(/allowlist/);
  });

  it("malinaw ang error kapag walang key", () => {
    expect(() => getChatProvider()).toThrow(/OPENROUTER_API_KEY, OPENAI_API_KEY, or GROQ_API_KEY/);
  });
});

describe("image provider", () => {
  it("OpenAI key lang ang naka-set", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    const provider = getImageProvider();
    expect(provider.name).toBe("openai");
    expect(provider.model).toBe("gpt-image-1");
  });

  it("OpenRouter key lang ang naka-set", () => {
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    const provider = getImageProvider();
    expect(provider.name).toBe("openrouter");
    expect(provider.model).toBe("google/gemini-2.5-flash-image");
  });

  it("OpenAI muna kapag pareho ang key", () => {
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    expect(getImageProvider().name).toBe("openai");
  });

  it("Groq lang ang naka-set — walang image provider", () => {
    process.env.GROQ_API_KEY = "gsk-test";
    expect(() => getImageProvider()).toThrow(/OPENAI_API_KEY or OPENROUTER_API_KEY/);
  });

  it("malinaw ang error kapag walang key", () => {
    expect(() => getImageProvider()).toThrow(/OPENAI_API_KEY or OPENROUTER_API_KEY/);
  });
});
