import { describe, expect, it } from "vitest";
import type { Chunk } from "@/lib/chunks";
import { rankChunks, selectChunks, terms } from "@/lib/chunk-search";

function chunk(idx: number, content: string, page = idx + 1): Chunk {
  return { idx, pageFrom: page, pageTo: page, content, tokens: Math.ceil(content.length / 3.2) };
}

const chunks: Chunk[] = [
  chunk(0, "Kabanata 1: Panimula. Ang pag-aaral na ito ay tungkol sa kalidad ng hangin sa Maynila."),
  chunk(1, "Kabanata 2: Metodolohiya. Gumamit kami ng survey sa 200 estudyante at ANOVA para sa datos."),
  chunk(2, "Kabanata 3: Resulta. Mataas ang antas ng polusyon tuwing umaga sa mga paaralan."),
];

describe("terms", () => {
  it("tinatanggal ang mga salitang walang dalang kahulugan", () => {
    expect(terms("Ano ang metodolohiya ng pag-aaral?")).toEqual(["metodolohiya", "aaral"]);
  });

  it("maliit na letra at numero lang ang tinatanggap", () => {
    expect(terms("GWA 1.75 ng estudyante")).toEqual(["gwa", "estudyante"]);
  });
});

describe("rankChunks", () => {
  it("inilalagay sa unahan ang kaugnay na pahina", () => {
    const ranked = rankChunks(chunks, "Ano ang metodolohiya ng survey?");
    expect(ranked[0].idx).toBe(1);
    expect(ranked[0].score).toBeGreaterThan(0);
  });

  it("hindi nakikita ang salitang wala sa file", () => {
    const ranked = rankChunks(chunks, "quantum entanglement");
    expect(ranked.every((entry) => entry.score === 0)).toBe(true);
  });
});

describe("selectChunks", () => {
  it("pinipili ang kaugnay na chunk sa loob ng budget", () => {
    const picked = selectChunks(chunks, "metodolohiya survey", 400);

    expect(picked.chunks.map((entry) => entry.idx)).toContain(1);
    expect(picked.tokens).toBeLessThanOrEqual(400);
  });

  it("sunod-sunod ang pahina ng napili", () => {
    const picked = selectChunks(chunks, "estudyante datos resulta", 400);
    const ids = picked.chunks.map((entry) => entry.idx);
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
  });

  it("unahan ng file kapag walang salitang tumama", () => {
    const picked = selectChunks(chunks, "zzz qqq", 400);
    expect(picked.chunks[0].idx).toBe(0);
  });

  it("sinasabing trimmed kapag hindi kasya lahat", () => {
    expect(selectChunks(chunks, "metodolohiya", 60).trimmed).toBe(true);
  });

  it("hindi kasya ang lahat kapag sapat ang budget", () => {
    const picked = selectChunks(chunks, "metodolohiya", 10_000);
    expect(picked.trimmed).toBe(false);
    expect(picked.chunks).toHaveLength(3);
  });

  it("putol ang pinakamalapit kapag maliit ang natitira", () => {
    const long = chunk(0, `metodolohiya ${"datos at survey ".repeat(200)}`);
    const picked = selectChunks([long], "metodolohiya", 400);

    expect(picked.chunks).toHaveLength(1);
    expect(picked.chunks[0].tokens).toBeLessThanOrEqual(400);
    expect(picked.chunks[0].content.length).toBeLessThan(long.content.length);
  });

  it("walang ibinabalik kapag talagang walang budget", () => {
    expect(selectChunks(chunks, "metodolohiya", 0).chunks).toEqual([]);
  });

  it("may naipapasa pa rin kahit napakaliit ng natira", () => {
    const picked = selectChunks(chunks, "metodolohiya", 30);

    expect(picked.chunks).toHaveLength(1);
    expect(picked.chunks[0].content.length).toBeGreaterThan(0);
    expect(picked.trimmed).toBe(true);
  });
});
