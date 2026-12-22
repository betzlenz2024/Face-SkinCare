import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client — lumalampas sa RLS. Para lang sa mga background job na
 * walang user session (hal. ang server-side push senders). Huwag gamitin sa kahit
 * anong path na tinatawag ng browser.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
