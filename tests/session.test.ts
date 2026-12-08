import { describe, expect, it } from "vitest";
import { AUTH_COOKIE_MAX_AGE, persistentCookieOptions } from "@/lib/supabase/session";

describe("persistentCookieOptions", () => {
  it("nagdadagdag ng 400 araw kapag walang maxAge", () => {
    const out = persistentCookieOptions({ path: "/", sameSite: "lax" });
    expect(out.maxAge).toBe(400 * 24 * 60 * 60);
    expect(out.maxAge).toBe(AUTH_COOKIE_MAX_AGE);
  });

  it("hindi ginagalaw ang ibang options", () => {
    const out = persistentCookieOptions({ path: "/", sameSite: "lax", httpOnly: false });
    expect(out.path).toBe("/");
    expect(out.sameSite).toBe("lax");
    expect(out.httpOnly).toBe(false);
  });

  it("maxAge: 0 (pagbura) ay nananatiling 0 — ito ang sign-out", () => {
    expect(persistentCookieOptions({ path: "/", maxAge: 0 }).maxAge).toBe(0);
  });

  it("hindi ino-override ang explicit na maxAge", () => {
    expect(persistentCookieOptions({ path: "/", maxAge: 60 }).maxAge).toBe(60);
  });
});
