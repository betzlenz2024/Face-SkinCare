import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { persistentCookieOptions } from "@/lib/supabase/session";

const FALLBACK_URL = "https://placeholder.supabase.co";
const FALLBACK_KEY = "placeholder-anon-key";

export async function createClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || FALLBACK_KEY;

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, persistentCookieOptions(options)),
          );
        } catch {
          // Called from a Server Component; safe to ignore when proxy refreshes sessions.
        }
      },
    },
  });
}
