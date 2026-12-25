import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getChatProvider, getImageProvider, providerReport } from "@/lib/providers";

const KEYS = [
  "OPENAI_API_KEY",
  "OPENROUTER_API_KEY",
  "GROQ_API_KEY",
  "GROQ_MODEL",
  "OPENROUTER_MODEL",
  "CHAT_PROVIDER",
  "CHAT_INPUT_TOKEN_BUDGET",
  "IMAGE_PROVIDER",
  "ANTSEED_API_KEY",
  "ANTSEED_BASE_URL",
  "ANTSEED_CHAT_MODEL",
  "ANTSEED_IMAGE_MODEL",
  "ANTSEED_CONTEXT_WINDOW",
  "ANTSEED_MAX_OUTPUT_TOKENS",
  "VERCEL",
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
    expect(() => getChatProvider()).toThrow(/ANTSEED_API_KEY with ANTSEED_BASE_URL/);
  });

  it("pinapangalanan kung bakit na-skip ang isang provider", () => {
    process.env.ANTSEED_API_KEY = "as-test";

    expect(() => getChatProvider()).toThrow(/antseed: ANTSEED_BASE_URL is not set/);
  });
});

describe("Antseed", () => {
  const BASE = "https://gateway.example.test/v1";

  it("DeepSeek V4.1 Flash ang chat model", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = BASE;

    const provider = getChatProvider();
    expect(provider.name).toBe("antseed");
    expect(provider.model).toBe("deepseek-v4.1-flash");
    expect(provider.reportsCost).toBe(false);
    expect(provider.client.baseURL).toBe(BASE);
  });

  it("configurable ang base URL at model id", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = "https://proxy.example.test/openai/v1/";
    process.env.ANTSEED_CHAT_MODEL = "deepseek/deepseek-v4.1-flash-1017";

    const provider = getChatProvider();
    expect(provider.model).toBe("deepseek/deepseek-v4.1-flash-1017");
    // Tinatanggal ang trailing slash para hindi maging `//chat/completions`.
    expect(provider.client.baseURL).toBe("https://proxy.example.test/openai/v1");
  });

  it("configurable ang context window at output cap", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = BASE;
    process.env.ANTSEED_CONTEXT_WINDOW = "32768";
    process.env.ANTSEED_MAX_OUTPUT_TOKENS = "4096";

    const provider = getChatProvider();
    expect(provider.contextWindow).toBe(32_768);
    expect(provider.maxOutputTokens).toBe(4_096);
  });

  it("hindi ginagamit kapag may key pero walang base URL", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.OPENAI_API_KEY = "sk-test";

    expect(getChatProvider().name).toBe("openai");
  });

  it("huli sa pila — hindi nang-aagaw sa OpenRouter", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = BASE;
    process.env.OPENROUTER_API_KEY = "sk-or-test";

    expect(getChatProvider().name).toBe("openrouter");
  });

  it("CHAT_PROVIDER=antseed pinipilit ito", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = BASE;
    process.env.OPENROUTER_API_KEY = "sk-or-test";
    process.env.CHAT_PROVIDER = "antseed";

    expect(getChatProvider().name).toBe("antseed");
  });

  it("GPT Image 2 ang image model", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = BASE;

    const provider = getImageProvider();
    expect(provider.name).toBe("antseed");
    expect(provider.model).toBe("gpt-image-2");
    expect(provider.client.baseURL).toBe(BASE);
  });

  it("IMAGE_PROVIDER=antseed pinipilit ito kahit may OpenAI key", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = BASE;
    process.env.OPENAI_API_KEY = "sk-test";
    process.env.IMAGE_PROVIDER = "antseed";

    expect(getImageProvider().name).toBe("antseed");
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
    expect(() => getImageProvider()).toThrow(/No image provider configured/);
  });

  it("malinaw ang error kapag walang key", () => {
    expect(() => getImageProvider()).toThrow(/ANTSEED_API_KEY with ANTSEED_BASE_URL/);
  });
});

describe("providerReport", () => {
  it("sinasabi kung aling provider at modelo ang napili", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = "https://gateway.example.test/v1";

    const report = providerReport();
    expect(report.ok).toBe(true);
    expect(report.chat?.name).toBe("antseed");
    expect(report.chat?.model).toBe("deepseek-v4.1-flash");
    expect(report.error).toBeNull();
  });

  it("ipinapakita ang dahilan kapag walang provider", () => {
    const report = providerReport();
    expect(report.ok).toBe(false);
    expect(report.chat).toBeNull();
    expect(report.error).toMatch(/No chat provider configured/);
    expect(report.missing).toContain("ANTSEED_API_KEY");
  });

  it("ipinapakita ang maling base URL", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = "api.antseed.com/v1";

    const report = providerReport();
    expect(report.ok).toBe(false);
    expect(report.antseed.problem).toMatch(/must start with http/);
  });

  it("hindi naghuhula kapag may key pero wala ang host", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.OPENAI_API_KEY = "sk-test";

    const report = providerReport();
    expect(report.chat?.name).toBe("openai");
    expect(report.keys.antseed).toBe(true);
    expect(report.antseed.baseUrlSet).toBe(false);
    expect(report.antseed.problem).toMatch(/ANTSEED_BASE_URL is not set/);
  });
});

describe("Antseed sa deployed server", () => {
  it("itinuturo ang loopback bilang hindi maabot", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = "http://localhost:8377/v1";
    process.env.VERCEL = "1";

    const report = providerReport();
    expect(report.ok).toBe(false);
    expect(report.antseed.problem).toMatch(/that localhost is the server, not your machine/);
  });

  it("pinapayagan ang loopback kapag hindi Vercel", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = "http://localhost:8377/v1";

    expect(providerReport().chat?.name).toBe("antseed");
  });

  it("hindi hinaharangan ang pampublikong host", () => {
    process.env.ANTSEED_API_KEY = "as-test";
    process.env.ANTSEED_BASE_URL = "https://gateway.example.test/v1";
    process.env.VERCEL = "1";

    expect(providerReport().chat?.name).toBe("antseed");
  });
});
