import { afterEach, describe, expect, it, vi } from "vitest";
import { ImageTextError, extractImageText, imageDataUrl, visionModel } from "@/lib/ocr";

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

  it("hindi tumatawag kapag walang OpenRouter key", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    const fetchMock = vi.fn(async () => completion("text"));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("hindi sumasabog kapag error ang provider", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => new Response("nope", { status: 502 }));

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "unavailable" });
  });

  it("hindi sumasabog kapag bumagsak ang network", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => {
      throw new Error("ECONNRESET");
    });

    await expect(
      extractImageText(PNG, "image/png", fetchMock as unknown as typeof fetch),
    ).rejects.toMatchObject({ reason: "unavailable" });
  });
});
