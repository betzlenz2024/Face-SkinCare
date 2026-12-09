import { describe, expect, it } from "vitest";
import {
  SESSION_IDLE_COOKIE_MAX_AGE,
  SESSION_IDLE_LIMIT_MS,
  idleCookieOptions,
  isIdleExpired,
} from "@/lib/session-idle";

const HOUR = 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

describe("isIdleExpired", () => {
  it("24 oras ang window", () => {
    expect(SESSION_IDLE_LIMIT_MS).toBe(24 * HOUR);
  });

  it("walang cookie → hindi expired (hindi basta itinatapon ang session)", () => {
    expect(isIdleExpired(undefined, NOW)).toBe(false);
    expect(isIdleExpired(null, NOW)).toBe(false);
    expect(isIdleExpired("", NOW)).toBe(false);
  });

  it("basura ang value → hindi expired", () => {
    expect(isIdleExpired("abc", NOW)).toBe(false);
    expect(isIdleExpired("0", NOW)).toBe(false);
    expect(isIdleExpired("-5", NOW)).toBe(false);
    expect(isIdleExpired("NaN", NOW)).toBe(false);
  });

  it("kamakailan lang → buhay pa", () => {
    expect(isIdleExpired(String(NOW - 1 * HOUR), NOW)).toBe(false);
    expect(isIdleExpired(String(NOW - 23 * HOUR), NOW)).toBe(false);
  });

  it("eksaktong 24 oras → buhay pa (hindi lalampas)", () => {
    expect(isIdleExpired(String(NOW - 24 * HOUR), NOW)).toBe(false);
  });

  it("lampas ng 1ms sa 24 oras → sarado na", () => {
    expect(isIdleExpired(String(NOW - 24 * HOUR - 1), NOW)).toBe(true);
  });

  it("dalawang araw na walang galaw → sarado", () => {
    expect(isIdleExpired(String(NOW - 48 * HOUR), NOW)).toBe(true);
  });

  it("sliding: bawat bagong kilos ay nagpapasariwa", () => {
    const firstVisit = NOW - 30 * HOUR;
    const lastInteraction = NOW - 2 * HOUR;

    expect(isIdleExpired(String(firstVisit), NOW)).toBe(true);
    expect(isIdleExpired(String(lastInteraction), NOW)).toBe(false);
  });
});

describe("idleCookieOptions", () => {
  it("mas mahaba ang cookie kaysa sa idle window", () => {
    expect(idleCookieOptions().maxAge).toBeGreaterThan(SESSION_IDLE_LIMIT_MS / 1000);
    expect(idleCookieOptions().maxAge).toBe(SESSION_IDLE_COOKIE_MAX_AGE);
  });

  it("hindi kayang basahin ng JavaScript", () => {
    expect(idleCookieOptions().httpOnly).toBe(true);
    expect(idleCookieOptions().sameSite).toBe("lax");
    expect(idleCookieOptions().path).toBe("/");
  });
});
