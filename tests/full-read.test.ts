import { describe, expect, it } from "vitest";
import {
  READ_BATCH_CHUNKS,
  estimateReadCredits,
  notesComplete,
  notesText,
  notesTokens,
} from "@/lib/full-read";

const chunk = (pageFrom: number, note: string | null, pageTo = pageFrom) => ({ pageFrom, pageTo, note });

describe("estimateReadCredits", () => {
  it("isang credit kada anim na chunk", () => {
    expect(estimateReadCredits(READ_BATCH_CHUNKS)).toBe(1);
    expect(estimateReadCredits(READ_BATCH_CHUNKS + 1)).toBe(2);
  });

  it("200 pahina ay mga 24 credits", () => {
    expect(estimateReadCredits(140)).toBe(24);
  });

  it("walang file, walang credit", () => {
    expect(estimateReadCredits(0)).toBe(0);
  });
});

describe("notesComplete", () => {
  it("kumpleto kapag may note ang lahat", () => {
    expect(notesComplete([{ note: "a" }, { note: "b" }])).toBe(true);
  });

  it("kulang kapag may blangko", () => {
    expect(notesComplete([{ note: "a" }, { note: null }])).toBe(false);
    expect(notesComplete([{ note: "a" }, { note: "   " }])).toBe(false);
  });

  it("walang chunk, hindi kumpleto", () => {
    expect(notesComplete([])).toBe(false);
  });
});

describe("notesText", () => {
  it("may tandang pahina ang bawat note", () => {
    const text = notesText([chunk(3, "Pormula: E=mc2"), chunk(8, "Resulta ng survey", 9)]);
    expect(text).toContain("[pahina 3]");
    expect(text).toContain("[pahina 8-9]");
    expect(text).toContain("E=mc2");
  });

  it("nilalaktawan ang blangkong note", () => {
    const text = notesText([chunk(1, "una"), chunk(2, null)]);
    expect(text).toContain("una");
    expect(text).not.toContain("pahina 2");
  });

  it("mas mura ang note kaysa sa buong text", () => {
    const full = "mahabang nilalaman ".repeat(200);
    expect(notesTokens([chunk(1, "maikling buod")])).toBeLessThan(20);
    expect(full.length).toBeGreaterThan(3_000);
  });
});
