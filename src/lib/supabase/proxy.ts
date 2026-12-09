import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { persistentCookieOptions } from "@/lib/supabase/session";

const FALLBACK_URL = "https://placeholder.supabase.co";
const FALLBACK_KEY = "placeholder-anon-key";

function isInvalidRefreshToken(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = "code" in error ? (error as { code?: unknown }).code : undefined;
  return code === "refresh_token_not_found";
}

/**
 * Ang `refresh_token_not_found` ay madalas hindi tunay na sign-out: kapag
 * dalawang request (o dalawang tab) sabay na nag-refresh, mananalo ang isa at
 * mababasa ng isa ang lumang token. Dati, binubura ng natatalo ang cookie —
 * pinapatay nito ang session na kaka-refresh lang ng nanalo.
 *
 * Kaya ngayon: iwanan lang ang cookie. Mababalewala ito sa susunod na
 * matagumpay na refresh, o mapapalitan kapag nag-sign in ulit.
 */
function warnInvalidRefreshToken() {
  console.warn(
    "[auth] refresh_token_not_found — session cookie iniwan (posibleng refresh race).",
  );
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || FALLBACK_KEY;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, persistentCookieOptions(options)),
        );
      },
    },
  });

  let user = null;

  try {
    const { data, error } = await supabase.auth.getUser();

    if (error && isInvalidRefreshToken(error)) warnInvalidRefreshToken();
    else user = data.user;
  } catch (error) {
    if (!isInvalidRefreshToken(error)) throw error;
    warnInvalidRefreshToken();
  }

  return {
    response,
    user,
    /**
     * `local` — walang network call. Kailangan itong laging gumana: kapag
     * nag-timeout o offline ang device, hindi dapat manatiling bukas ang
     * session dahil lang nabigo ang pag-revoke sa server.
     */
    async signOut() {
      await supabase.auth.signOut({ scope: "local" });
      return response;
    },
  };
}
