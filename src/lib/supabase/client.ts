import { createBrowserClient } from "@supabase/ssr";
import { AUTH_COOKIE_MAX_AGE } from "@/lib/supabase/session";

const FALLBACK_URL = "https://placeholder.supabase.co";
const FALLBACK_KEY = "placeholder-anon-key";

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || FALLBACK_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || FALLBACK_KEY;
  return createBrowserClient(url, key, {
    cookieOptions: { maxAge: AUTH_COOKIE_MAX_AGE },
  });
}
