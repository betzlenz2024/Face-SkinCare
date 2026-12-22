import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { SESSION_IDLE_COOKIE, idleCookieOptions, isIdleExpired } from "@/lib/session-idle";
import { HOME_PATH, PROTECTED_PREFIXES } from "@/lib/routes";

const AUTH_PAGES = ["/login", "/signup"];

/**
 * Ang redirect ay bagong response, kaya nawawala ang refreshed na cookies na
 * inilagay ng updateSession(). Kapag nawala iyon, lumang refresh token ang
 * gagamitin sa susunod na request at puwedeng ma-invalidate — kaya kailangang
 * kopyahin.
 */
function redirectWithCookies(
  request: NextRequest,
  response: NextResponse,
  pathname: string,
  params?: Record<string, string>,
) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  for (const [key, value] of Object.entries(params ?? {})) {
    url.searchParams.set(key, value);
  }

  const redirect = NextResponse.redirect(url);
  for (const cookie of response.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

export async function proxy(request: NextRequest) {
  const { response, user, signOut } = await updateSession(request);
  const { pathname } = request.nextUrl;
  const lastSeen = request.cookies.get(SESSION_IDLE_COOKIE)?.value;

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  const isAuthPage = AUTH_PAGES.includes(pathname);

  // 24 oras na tuloy-tuloy na walang kilos — doon lang talaga isinasara.
  if (user && isIdleExpired(lastSeen)) {
    const cleared = await signOut();
    const redirect = redirectWithCookies(request, cleared, "/login", { reason: "idle" });
    redirect.cookies.delete(SESSION_IDLE_COOKIE);
    return redirect;
  }

  // Kung sariwa pa ang huling kilos pero wala nang user, hindi idle ang dahilan:
  // namatay ang session ng Supabase nang hindi inaasahan. Iba ang mensahe.
  const diedUnexpectedly = !user && Boolean(lastSeen) && !isIdleExpired(lastSeen);

  if (user) {
    // Sliding: sariwain ang oras sa bawat request, kaya habang gumagamit,
    // hindi umaabot sa 24 oras na walang kilos.
    response.cookies.set(SESSION_IDLE_COOKIE, String(Date.now()), idleCookieOptions());
  } else if (lastSeen) {
    response.cookies.delete(SESSION_IDLE_COOKIE);
  }

  if (isProtected && !user) {
    const redirect = redirectWithCookies(request, response, "/login", { next: pathname });
    if (diedUnexpectedly) redirect.cookies.set(SESSION_IDLE_COOKIE, "", { path: "/", maxAge: 0 });
    return redirect;
  }

  // Naka-log in na siya: ang chat ang simula, hindi ang marketing page.
  // Dito bumabagsak ang lumang PWA (start_url "/") at ang mga bookmark.
  if (user && pathname === "/") {
    const question = request.nextUrl.searchParams.get("q");
    return redirectWithCookies(request, response, HOME_PATH, question ? { q: question } : undefined);
  }

  if (user && isAuthPage) {
    return redirectWithCookies(request, response, HOME_PATH);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
