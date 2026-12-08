import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { braveConfigured, braveSearch } from "@/lib/brave-search";

const originalFetch = global.fetch;

beforeEach(() => {
  delete process.env.BRAVE_API_KEY;
});

afterEach(() => {
  global.fetch = originalFetch;
  delete process.env.BRAVE_API_KEY;
  vi.restoreAllMocks();
});

describe("braveConfigured", () => {
  it("false kapag walang key", () => {
    expect(braveConfigured()).toBe(false);
  });

  it("true kapag may key", () => {
    process.env.BRAVE_API_KEY = "k";
    expect(braveConfigured()).toBe(true);
  });
});

describe("braveSearch", () => {
  it("throws kapag walang key", async () => {
    await expect(braveSearch("x")).rejects.toThrow(/BRAVE_API_KEY/);
  });

  it("5 lang ang ibinabalik kahit 9 ang dumating", async () => {
    process.env.BRAVE_API_KEY = "k";
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        web: { results: Array.from({ length: 9 }, (_, i) => ({ title: `P${i}`, url: `https://e.ph/${i}`, description: "d" })) },
      }),
    })) as unknown as typeof fetch;

    expect(await braveSearch("q")).toHaveLength(5);
  });

  it("nililinis ang HTML at whitespace", async () => {
    process.env.BRAVE_API_KEY = "k";
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ web: { results: [{ title: "<b>Product</b>", url: "https://e.ph", description: "  <p>Contains   niacinamide</p> " }] } }),
    })) as unknown as typeof fetch;

    const [first] = await braveSearch("q");
    expect(first.title).toBe("Product");
    expect(first.description).toBe("Contains niacinamide");
  });

  it("country=ph, count=5, at may header", async () => {
    process.env.BRAVE_API_KEY = "secret-key";
    let captured: { url: string; headers: Record<string, string> } | null = null;
    global.fetch = vi.fn(async (url: unknown, init: unknown) => {
      const i = init as { headers: Record<string, string> };
      captured = { url: String(url), headers: i.headers };
      return { ok: true, json: async () => ({ web: { results: [] } }) };
    }) as unknown as typeof fetch;

    await braveSearch("niacinamide serum");

    expect(captured!.url).toContain("country=ph");
    expect(captured!.url).toContain("count=5");
    expect(captured!.headers["X-Subscription-Token"]).toBe("secret-key");
  });

  it("throws kapag hindi 200", async () => {
    process.env.BRAVE_API_KEY = "k";
    global.fetch = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })) as unknown as typeof fetch;
    await expect(braveSearch("q")).rejects.toThrow(/429/);
  });

  it("walang resulta → empty array, hindi crash", async () => {
    process.env.BRAVE_API_KEY = "k";
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) })) as unknown as typeof fetch;
    expect(await braveSearch("q")).toEqual([]);
  });
});

describe("braveSearch — hindi pinagkakatiwalaan ang URL", () => {
  it("tinatanggihan ang javascript: at hindi-URL", async () => {
    process.env.BRAVE_API_KEY = "k";
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        web: {
          results: [
            { title: "Mali", url: "javascript:alert(1)", description: "d" },
            { title: "Wala", url: "not a url", description: "d" },
            { title: "Tama", url: "https://shop.example.ph/x", description: "d" },
          ],
        },
      }),
    })) as unknown as typeof fetch;

    const results = await braveSearch("x");
    expect(results).toHaveLength(1);
    expect(results[0].url).toBe("https://shop.example.ph/x");
  });
});
