import { describe, expect, it } from "vitest";
import {
  CHAT_FREE_DAILY_LIMIT,
  CHAT_MAX_DAILY_LIMIT,
  CHAT_PURCHASE_BONUS_CAP,
  CHAT_SEARCH_DAILY_LIMIT,
  dailyChatLimit,
  startOfManilaDay,
} from "@/lib/chat-limit";

describe("dailyChatLimit", () => {
  it("10 ang base kahit walang binili", () => {
    expect(CHAT_FREE_DAILY_LIMIT).toBe(10);
    expect(dailyChatLimit(0)).toBe(10);
  });

  it("1 credit = 1 dagdag na tanong", () => {
    expect(dailyChatLimit(1)).toBe(11);
    expect(dailyChatLimit(5)).toBe(15);
  });

  it("naka-cap sa 60", () => {
    expect(CHAT_PURCHASE_BONUS_CAP).toBe(50);
    expect(CHAT_MAX_DAILY_LIMIT).toBe(60);
    expect(dailyChatLimit(50)).toBe(60);
    expect(dailyChatLimit(999)).toBe(60);
  });

  it("hindi bababa sa base ang negatibo", () => {
    expect(dailyChatLimit(-3)).toBe(10);
  });

  it("NaN ay base, Infinity ay cap", () => {
    expect(dailyChatLimit(Number.NaN)).toBe(10);
    expect(dailyChatLimit(Number.POSITIVE_INFINITY)).toBe(60);
  });

  it("truncate ang decimal", () => {
    expect(dailyChatLimit(2.9)).toBe(12);
  });
});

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
    expect(CHAT_SEARCH_DAILY_LIMIT).toBe(3);
  });
});
