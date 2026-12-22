import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_IDLE_COOKIE } from "@/lib/session-idle";

const { updateSession } = vi.hoisted(() => ({ updateSession: vi.fn() }));
vi.mock("@/lib/supabase/proxy", () => ({ updateSession }));

const { proxy } = await import("@/proxy");

const HOUR = 60 * 60 * 1000;
const USER = { id: "u1" };

function request(path: string, cookies: Record<string, string> = {}) {
  const headers = new Headers();
  const jar = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  if (jar) headers.set("cookie", jar);
  return new NextRequest(`https://studentai.test${path}`, { headers });
}

/** Ibinabalik ng updateSession ang response na dala ang refreshed na cookies. */
function session(user: unknown) {
  updateSession.mockResolvedValue({
    response: NextResponse.next(),
    user,
    signOut: vi.fn(async () => NextResponse.next()),
  });
}

function idleCookieFrom(response: NextResponse) {
  return response.cookies.get(SESSION_IDLE_COOKIE);
}

beforeEach(() => {
  updateSession.mockReset();
});

describe("proxy — sliding 24h session", () => {
  it("nagsasariwa ng oras sa bawat request", async () => {
    session(USER);
    const before = Date.now();
    const res = await proxy(request("/assistant"));
    const cookie = idleCookieFrom(res);

    expect(cookie?.value).toBeDefined();
    expect(Number(cookie?.value)).toBeGreaterThanOrEqual(before);
  });

  it("hindi pa nag-e-expire kahit 23 oras nang walang galaw", async () => {
    session(USER);
    const res = await proxy(request("/assistant", { [SESSION_IDLE_COOKIE]: String(Date.now() - 23 * HOUR) }));

    expect(res.headers.get("location")).toBeNull();
    expect(Number(idleCookieFrom(res)?.value)).toBeGreaterThan(Date.now() - 1000);
  });

  it("isinasara pagkatapos ng 24 oras na tuloy-tuloy na walang kilos", async () => {
    const signOut = vi.fn(async () => NextResponse.next());
    updateSession.mockResolvedValue({ response: NextResponse.next(), user: USER, signOut });

    const res = await proxy(request("/assistant", { [SESSION_IDLE_COOKIE]: String(Date.now() - 25 * HOUR) }));

    expect(signOut).toHaveBeenCalledOnce();
    expect(res.headers.get("location")).toContain("/login");
    expect(res.headers.get("location")).toContain("reason=idle");
    expect(idleCookieFrom(res)?.value).toBe("");
  });

  it("hindi isinasara kapag walang rekord ng huling kilos", async () => {
    session(USER);
    const res = await proxy(request("/assistant"));

    expect(res.headers.get("location")).toBeNull();
  });

  it("hindi isinasara kapag basura ang cookie", async () => {
    session(USER);
    const res = await proxy(request("/assistant", { [SESSION_IDLE_COOKIE]: "basura" }));

    expect(res.headers.get("location")).toBeNull();
  });

  it("wala pang login: papuntang /login, at binubura ang lumang rekord", async () => {
    session(null);
    const res = await proxy(request("/assistant", { [SESSION_IDLE_COOKIE]: String(Date.now() - 25 * HOUR) }));

    expect(res.headers.get("location")).toContain("/login");
    expect(res.headers.get("location")).toContain("next=%2Fassistant");
    expect(idleCookieFrom(res)?.value).toBe("");
  });

  it("pampublikong page: hindi ginagalaw ang session", async () => {
    session(null);
    const res = await proxy(request("/"));

    expect(res.headers.get("location")).toBeNull();
    expect(idleCookieFrom(res)).toBeUndefined();
  });

  it("naka-login na pero pumunta sa /login: itinataboy sa home page", async () => {
    session(USER);
    const res = await proxy(request("/login"));

    expect(res.headers.get("location")).toContain("/assistant");
  });

  it("naka-login na pero bumalik sa landing page: papuntang chat", async () => {
    session(USER);
    const res = await proxy(request("/"));

    expect(res.headers.get("location")).toContain("/assistant");
  });

  it("bumalik sa landing page na may tanong: dala pa rin ang tanong", async () => {
    session(USER);
    const res = await proxy(request("/?q=ano+ang+photosynthesis"));
    const url = new URL(res.headers.get("location") ?? "");

    expect(url.pathname).toBe("/assistant");
    expect(url.searchParams.get("q")).toBe("ano ang photosynthesis");
  });
});
