import { describe, expect, it } from "vitest";
import { CHUNK_CHARS, chunkPages } from "@/lib/chunks";

const paragraph = (label: string) => `${label}. `.padEnd(400, "lorem ipsum dolor sit amet ");

describe("chunkPages", () => {
  it("hinahati ang mahabang pahina sa maraming chunk", () => {
    const page = paragraph("chapter one").repeat(20);
    const chunks = chunkPages([page]);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(CHUNK_CHARS);
      expect(chunk.tokens).toBeGreaterThan(0);
    }
  });

  it("may tandang pahina ang bawat chunk", () => {
    const pages = Array.from({ length: 12 }, (_, i) => paragraph(`pahina ${i + 1}`));
    const chunks = chunkPages(pages);

    expect(chunks[0].pageFrom).toBe(1);
    expect(chunks[chunks.length - 1].pageTo).toBe(12);
    for (const chunk of chunks) {
      expect(chunk.pageFrom).toBeLessThanOrEqual(chunk.pageTo);
    }
  });

  it("hindi nawawala ang text", () => {
    const pages = Array.from({ length: 8 }, (_, i) => paragraph(`seksyon ${i + 1}`));
    const chunks = chunkPages(pages);
    const joined = chunks.map((chunk) => chunk.content).join(" ");

    for (let i = 1; i <= 8; i += 1) {
      expect(joined).toContain(`seksyon ${i}.`);
    }
  });

  it("walang chunk kapag walang laman", () => {
    expect(chunkPages([])).toEqual([]);
    expect(chunkPages(["   ", "\n"])).toEqual([]);
  });

  it("sunod-sunod ang idx", () => {
    const chunks = chunkPages([paragraph("a").repeat(30)]);
    expect(chunks.map((chunk) => chunk.idx)).toEqual(chunks.map((_, i) => i));
  });
});
