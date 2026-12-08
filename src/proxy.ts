import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/scan",
  "/analysis",
  "/routine",
  "/assistant",
  "/progress",
  "/profile",
  "/settings",
];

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
  const { response, user } = await updateSession(request);
  const { pathname } = request.nextUrl;

  const isProtected = PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  const isAuthPage = AUTH_PAGES.includes(pathname);

  if (isProtected && !user) {
    return redirectWithCookies(request, response, "/login", { next: pathname });
  }

  if (isAuthPage && user) {
    return redirectWithCookies(request, response, "/dashboard");
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
