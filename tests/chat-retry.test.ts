import { describe, expect, it } from "vitest";
import { dropLastExchange } from "@/lib/chat-retry";

const u = (content: string) => ({ role: "user" as const, content });
const a = (content: string) => ({ role: "assistant" as const, content });

describe("dropLastExchange", () => {
  it("inaalis ang tanong at ang blangkong sagot", () => {
    expect(dropLastExchange([u("una"), a("sagot"), u("pangalawa"), a("")])).toEqual([
      u("una"),
      a("sagot"),
    ]);
  });

  it("inaalis din ang bahagyang sagot", () => {
    expect(dropLastExchange([u("tanong"), a("kalahating sag")])).toEqual([]);
  });

  it("inaalis ang tanong kapag walang sagot pa", () => {
    expect(dropLastExchange([u("una"), a("sagot"), u("pangalawa")])).toEqual([u("una"), a("sagot")]);
  });

  it("walang ginagawa sa blangkong usapan", () => {
    expect(dropLastExchange([])).toEqual([]);
  });

  it("hindi ginalaw ang orihinal", () => {
    const original = [u("tanong"), a("sagot")];
    dropLastExchange(original);
    expect(original).toHaveLength(2);
  });
});
