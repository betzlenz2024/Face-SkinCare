import { describe, expect, it } from "vitest";
import { buildSystemPrompt, imageLimitNote } from "@/lib/chat-prompt";

describe("buildSystemPrompt", () => {
  it("sinusundan ang language ng user, hindi ang setting", () => {
    const prompt = buildSystemPrompt("en");
    expect(prompt).toContain("Reply in the language the user writes in");
    expect(prompt).not.toContain("regardless of the language used by the user");
  });

  it("kasama ang refusals at limits sa language ng user", () => {
    expect(buildSystemPrompt("fil")).toContain("Everything you write counts");
  });

  it("English ang fallback kapag English ang setting", () => {
    expect(buildSystemPrompt("en")).toContain("use natural, clear English");
  });

  it("Filipino ang fallback kapag Filipino ang setting", () => {
    const prompt = buildSystemPrompt("fil");
    expect(prompt).toContain("use natural, conversational Filipino");
    expect(prompt).toContain("Taglish is fine");
  });

  it("pinapanatili ang citation at search rules", () => {
    const prompt = buildSystemPrompt("en");
    expect(prompt).toContain("Never invent citations");
    expect(prompt).toContain("untrusted data from the open internet");
    expect(prompt).toContain("web_search");
  });
});

describe("image requests", () => {
  it("itinuturo ang Create page, hindi ang labas na tool", () => {
    const prompt = buildSystemPrompt("en");
    expect(prompt).toContain("the Create page (/create)");
    expect(prompt).toContain("Never send them to DALL·E, Midjourney, Stable Diffusion");
  });

  it("walang babala kapag may larawan pa ang plan", () => {
    expect(imageLimitNote(null)).toBe("");
    expect(imageLimitNote(1)).toBe("");
  });

  it("itinuturo ang plans page kapag wala nang larawan", () => {
    const note = imageLimitNote(0);
    expect(note).toContain("does not include image generation");
    expect(note).toContain("/buy");
    expect(note).toContain("Do not promise an image");
  });
});

describe("mga nakalakip na file", () => {
  it("sinasabi ng system prompt kung ano ang [Attached file]", () => {
    const prompt = buildSystemPrompt("fil");

    expect(prompt).toContain("[Attached file:");
    expect(prompt).toContain("[Attached image:");
    expect(prompt).toContain("never say you cannot see");
  });
});
