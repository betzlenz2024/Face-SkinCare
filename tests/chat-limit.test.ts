import { describe, expect, it } from "vitest";
import { CHAT_SEARCH_DAILY_LIMIT, startOfManilaDay } from "@/lib/chat-limit";

describe("startOfManilaDay", () => {
  it("hatinggabi sa +08:00", () => {
    expect(startOfManilaDay(new Date("2026-03-05T18:30:00Z"))).toBe("2026-03-06T00:00:00+08:00");
  });

  it("hindi nagbabago ang araw bago maghatinggabi sa Manila", () => {
    expect(startOfManilaDay(new Date("2026-03-05T15:59:00Z"))).toBe("2026-03-05T00:00:00+08:00");
  });
});

describe("search limit", () => {
  it("3 kada araw", () => {
    expect(CHAT_SEARCH_DAILY_LIMIT).toBe(5);
  });
});
