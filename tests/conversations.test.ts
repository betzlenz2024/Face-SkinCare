import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONVERSATION_TITLE,
  conversationTitle,
  displayTitle,
  isUntitled,
  sanitizeTitle,
} from "@/lib/conversations";

describe("conversationTitle", () => {
  it("ginagawang isang linya ang tanong", () => {
    expect(conversationTitle("  Ano ang   GWA\nko?  ")).toBe("Ano ang GWA ko?");
  });

  it("hindi pinalalaki ang simpleng hi", () => {
    expect(conversationTitle("hi")).toBe("hi");
    expect(conversationTitle("Hi!")).toBe("Hi!");
    expect(conversationTitle("  hello  ")).toBe("hello");
  });

  it("hinahayaang buo ang maikling tanong", () => {
    expect(conversationTitle("Paano mag-apply ng DOST scholarship?")).toBe(
      "Paano mag-apply ng DOST scholarship?",
    );
  });

  it("pinipigilan ang napakahabang tanong", () => {
    const title = conversationTitle("a".repeat(200));
    expect(title.length).toBeLessThanOrEqual(61);
    expect(title.endsWith("…")).toBe(true);
  });

  it("pinutol sa salita, hindi sa gitna ng salita", () => {
    const question =
      "Gawan mo ako ng buong weekly report tungkol sa GoodDollar at ipaliwanag ang metrics";
    const title = conversationTitle(question);
    const body = title.slice(0, -1);

    expect(title.endsWith("…")).toBe(true);
    expect(question.startsWith(body)).toBe(true);
    // Sa gitna ng salita dapat mapuputol kung hindi umatras sa huling espasyo.
    expect(question[body.length]).toBe(" ");
  });

  it("default ang pamagat kapag walang laman", () => {
    expect(conversationTitle("   \n ")).toBe(DEFAULT_CONVERSATION_TITLE);
  });
});

describe("isUntitled", () => {
  it("totoo kapag default o wala", () => {
    expect(isUntitled(null)).toBe(true);
    expect(isUntitled("")).toBe(true);
    expect(isUntitled(DEFAULT_CONVERSATION_TITLE)).toBe(true);
  });

  it("hindi na gagalawin ang pinangalanan ng user", () => {
    expect(isUntitled("Thesis outline")).toBe(false);
  });
});

describe("sanitizeTitle", () => {
  it("nililinis ang pamagat na itina-type ng user", () => {
    expect(sanitizeTitle("  Thesis   outline\n")).toBe("Thesis outline");
  });

  it("null kapag blangko — walang usapang walang pangalan", () => {
    expect(sanitizeTitle("   ")).toBeNull();
  });

  it("pinapaikli ang sobrang haba", () => {
    const title = sanitizeTitle("a".repeat(200));
    expect(title).not.toBeNull();
    expect(title!.length).toBeLessThanOrEqual(61);
  });
});

describe("displayTitle", () => {
  it("ang unang tanong ang pamagat habang wala pang naka-save", () => {
    expect(displayTitle(null, "hi")).toBe("hi");
    expect(displayTitle(DEFAULT_CONVERSATION_TITLE, "hi")).toBe("hi");
  });

  it("hindi ginagalaw ang pinangalanan ng user", () => {
    expect(displayTitle("Physics reviewer", "hi")).toBe("Physics reviewer");
  });

  it("wala pang pamagat kapag wala pang tanong", () => {
    expect(displayTitle(null, null)).toBeNull();
    expect(displayTitle(DEFAULT_CONVERSATION_TITLE, "   ")).toBeNull();
  });
});
