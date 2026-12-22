import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/chat-prompt";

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
