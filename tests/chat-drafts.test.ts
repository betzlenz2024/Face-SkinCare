import { beforeEach, describe, expect, it } from "vitest";
import { clearDraft, forgetDrafts, readDraft, saveDraft } from "@/lib/chat-drafts";

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    raw: map,
  };
}

let store: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  store = fakeStorage();
});

describe("draft kada usapan", () => {
  it("hindi naghahalo ang draft ng dalawang usapan", () => {
    saveDraft("a", "para kay A", store);
    saveDraft("b", "para kay B", store);
    expect(readDraft("a", store)).toBe("para kay A");
    expect(readDraft("b", store)).toBe("para kay B");
  });

  it("may sariling draft ang bagong chat", () => {
    saveDraft(null, "hindi pa naka-save", store);
    saveDraft("a", "may usapan na", store);
    expect(readDraft(null, store)).toBe("hindi pa naka-save");
    expect(readDraft("a", store)).toBe("may usapan na");
  });

  it("blangkong draft ay binubura, hindi itinatabi", () => {
    saveDraft("a", "may laman", store);
    saveDraft("a", "   ", store);
    expect(readDraft("a", store)).toBe("");
    expect(store.raw.size).toBe(0);
  });

  it("binubura ang draft kapag naipadala na", () => {
    saveDraft("a", "tanong", store);
    clearDraft("a", store);
    expect(readDraft("a", store)).toBe("");
  });

  it("hindi sumasabog kapag basag ang naka-save na JSON", () => {
    store.setItem("skinsight:drafts", "{hindi json");
    expect(readDraft("a", store)).toBe("");
    saveDraft("a", "bago", store);
    expect(readDraft("a", store)).toBe("bago");
  });

  it("hindi sumasabog kapag listahan ang naka-save", () => {
    store.setItem("skinsight:drafts", '["a","b"]');
    expect(readDraft("a", store)).toBe("");
  });

  it("hindi sumasabog kapag walang storage", () => {
    expect(readDraft("a", null)).toBe("");
    expect(() => saveDraft("a", "x", null)).not.toThrow();
    expect(() => clearDraft("a", null)).not.toThrow();
  });

  it("binubura lahat kapag nag-log out", () => {
    saveDraft("a", "isa", store);
    saveDraft(null, "dalawa", store);
    forgetDrafts(store);
    expect(readDraft("a", store)).toBe("");
    expect(readDraft(null, store)).toBe("");
    expect(store.raw.size).toBe(0);
  });

  it("hindi lumalampas sa 20,000 characters", () => {
    saveDraft("a", "x".repeat(30_000), store);
    expect(readDraft("a", store)).toHaveLength(20_000);
  });
});
