import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ImageTextError,
  MAX_OCR_OUTPUT_TOKENS,
  estimateVisionInputTokens,
  extractImageText,
  imageDataUrl,
  visionModel,
  visionProvider,
} from "@/lib/ocr";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function completion(content: string) {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("extractImageText", () => {
  it("ibinabalik ang text na nabasa sa larawan", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => completion("  GWA ko ay 1.75\nIkalawang semester  \n"));

    const result = await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);

    expect(result.text).toBe("GWA ko ay 1.75\nIkalawang semester");
    expect(result.truncated).toBe(false);
  });

  it("ipinapadala ang larawan bilang data URL sa vision model", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => completion("text"));

    await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      model: string;
      messages: { content: { type: string; image_url?: { url: string } }[] }[];
    };

    expect(url).toContain("/chat/completions");
    expect(body.model).toBe(visionModel());
    expect(body.messages[0].content[1].image_url?.url).toBe(imageDataUrl(PNG, "image/png"));
  });

  it("sinasabing unreadable kapag NO_TEXT ang sagot", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => completion("NO_TEXT"));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "unreadable" });
  });

  it("sinasabing unreadable kapag walang laman ang sagot", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => completion("   "));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toBeInstanceOf(ImageTextError);
  });

  it("hindi tumatawag kapag walang key sa kahit anong provider", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("VISION_PROVIDER", "");
    const fetchMock = vi.fn(async () => completion("text"));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sinasabi ang totoong dahilan kapag error ang provider", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    const fetchMock = vi.fn(async () => new Response("nope", { status: 502 }));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "upstream" });
  });

  it("may detalye sa error para sa log, walang key sa loob", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    const fetchMock = vi.fn(async () => new Response('{"error":"invalid api key"}', { status: 401 }));

    const error = (await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch).catch(
      (caught) => caught,
    )) as ImageTextError;

    expect(error.reason).toBe("auth");
    expect(error.detail).toContain("401");
    expect(error.detail).toContain("invalid api key");
    expect(error.detail).not.toContain("test-key");
  });

  it("sinasabing network kapag bumagsak ang koneksyon", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    const fetchMock = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "network" });
  });
});

describe("visionProvider", () => {
  const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

  it("OpenRouter ang una kapag may tatlong key", () => {
    const provider = visionProvider(env({ OPENROUTER_API_KEY: "a", OPENAI_API_KEY: "b", GROQ_API_KEY: "c" }));
    expect(provider?.name).toBe("openrouter");
    expect(provider?.model).toBe("google/gemini-2.5-flash");
  });

  it("lumilipat sa OpenAI kapag wala ang OpenRouter key", () => {
    const provider = visionProvider(env({ OPENAI_API_KEY: "b" }));
    expect(provider).toMatchObject({ name: "openai", baseUrl: "https://api.openai.com/v1" });
    expect(provider?.model).toBe("gpt-4o-mini");
  });

  it("lumilipat sa Groq kapag iyon lang ang may key", () => {
    const provider = visionProvider(env({ GROQ_API_KEY: "c" }));
    expect(provider?.name).toBe("groq");
    expect(provider?.baseUrl).toBe("https://api.groq.com/openai/v1");
  });

  it("qwen3.8-27b ang vision model ng Groq, hindi Llama 4 Scout", () => {
    // Tinatanggap pa ng Groq ang Scout para sa text, pero hindi para sa larawan.
    const provider = visionProvider(env({ GROQ_API_KEY: "c" }));
    expect(provider?.model).toBe("qwen/qwen3.8-27b");
    expect(provider?.model).not.toContain("llama-4-scout");
  });

  it("VISION_PROVIDER ang may huling salita", () => {
    const provider = visionProvider(env({ OPENROUTER_API_KEY: "a", GROQ_API_KEY: "c", VISION_PROVIDER: "groq" }));
    expect(provider?.name).toBe("groq");
  });

  it("sinusunod ang model override", () => {
    const provider = visionProvider(env({ GROQ_API_KEY: "c", GROQ_VISION_MODEL: "custom-vision" }));
    expect(provider?.model).toBe("custom-vision");
  });

  it("walang provider kapag walang key", () => {
    expect(visionProvider(env({}))).toBeNull();
  });
});

describe("extractImageText sa ibang provider", () => {
  it("ginagamit ang OpenAI kapag wala ang OpenRouter key", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "sk-openai");
    const fetchMock = vi.fn(async () => completion("GWA 1.75"));

    await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-openai");
    expect(JSON.parse(init.body as string).model).toBe("gpt-4o-mini");
  });

  it("sinasabing putol kapag umabot sa max_tokens", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: "mahabang text" }, finish_reason: "length" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );

    const result = await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);
    expect(result.truncated).toBe(true);
  });
});

describe("bayad sa OCR", () => {
  it("ibinabalik ang totoong usage para sa settle", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "GWA 1.75" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 1_311, completion_tokens: 42 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );

    const result = await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);
    expect(result.usage).toEqual({ input: 1_311, output: 42 });
  });

  it("walang usage, walang sagot — tantya ang gagamitin", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => completion("text"));

    const result = await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);
    expect(result.usage).toBeNull();
  });

  it("2,048 ang max_tokens ng OCR", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => completion("text"));

    await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).max_tokens).toBe(MAX_OCR_OUTPUT_TOKENS);
  });

  it("maliit ang hold para sa maliit na larawan", () => {
    expect(estimateVisionInputTokens(new Uint8Array(0))).toBe(900);
    expect(estimateVisionInputTokens(new Uint8Array(300_000))).toBe(1_400);
  });

  it("may kisame ang tantya", () => {
    expect(estimateVisionInputTokens(new Uint8Array(4_000_000))).toBe(4_100);
  });

  it("2,048 ang larawan sa Groq, anuman ang laki", () => {
    expect(estimateVisionInputTokens(new Uint8Array(0), "groq")).toBe(2_148);
    expect(estimateVisionInputTokens(new Uint8Array(2_000_000), "groq")).toBe(2_148);
  });
});

describe("fallback sa ibang provider", () => {
  it("lumilipat sa susunod kapag 401 ang una", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "bad-key");
    vi.stubEnv("OPENAI_API_KEY", "good-key");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("VISION_PROVIDER", "");

    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("openrouter")
        ? new Response('{"error":"invalid key"}', { status: 401 })
        : completion("GWA 1.75"),
    );

    const result = await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);

    expect(result.text).toBe("GWA 1.75");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("api.openai.com");
  });

  it("hindi lumilipat kapag walang text ang larawan", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "a");
    vi.stubEnv("OPENAI_API_KEY", "b");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("VISION_PROVIDER", "");

    const fetchMock = vi.fn(async () => completion("NO_TEXT"));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "unreadable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("pinagsasama ang lahat ng dahilan kapag lahat bumagsak", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "a");
    vi.stubEnv("OPENAI_API_KEY", "b");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("VISION_PROVIDER", "");

    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("openrouter")
        ? new Response("down", { status: 500 })
        : new Response("bad key", { status: 401 }),
    );

    const error = (await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch).catch(
      (caught) => caught,
    )) as ImageTextError;

    expect(error.reason).toBe("unavailable");
    expect(error.detail).toContain("openrouter");
    expect(error.detail).toContain("openai");
  });
});

describe("fallback sa model kapag mali ang override", () => {
  it("sinusubukan ang naka-verify na default kapag 404 ang naka-pin", async () => {
    vi.stubEnv("GROQ_API_KEY", "key");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("VISION_PROVIDER", "");
    // Lumang model na naka-pin sa env, gaya ng nangyari sa produksyon.
    vi.stubEnv("GROQ_VISION_MODEL", "meta-llama/llama-4-scout-17b-16e-instruct");

    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const model = JSON.parse(String(init.body)).model as string;
      return model === "qwen/qwen3.8-27b"
        ? completion("GWA 1.75")
        : new Response('{"error":{"message":"does not support image input"}}', { status: 400 });
    });

    const result = await extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch);

    expect(result.text).toBe("GWA 1.75");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const second = JSON.parse(String(fetchMock.mock.calls[1][1].body)) as { model: string };
    expect(second.model).toBe("qwen/qwen3.8-27b");
  });

  it("hindi na inuulit ang parehong model", async () => {
    vi.stubEnv("GROQ_API_KEY", "key");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("VISION_PROVIDER", "");
    vi.stubEnv("GROQ_VISION_MODEL", "");

    const fetchMock = vi.fn(async () => new Response("nope", { status: 400 }));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "model" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("hindi sinusubukan ang ibang model kapag 401", async () => {
    vi.stubEnv("GROQ_API_KEY", "key");
    vi.stubEnv("OPENROUTER_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("VISION_PROVIDER", "");
    vi.stubEnv("GROQ_VISION_MODEL", "some/other-model");

    const fetchMock = vi.fn(async () => new Response("bad key", { status: 401 }));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "auth" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
