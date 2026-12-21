import type { SupabaseClient } from "@supabase/supabase-js";

export type CreditSummary = {
  ok: boolean;
  available: number;
  expires_at: string | null;
  plan_code: string | null;
  plan_credits: number | null;
  plan_ends_at: string | null;
  is_trial: boolean;
};

export async function readCreditSummary(supabase: SupabaseClient): Promise<CreditSummary | null> {
  const { data, error } = await supabase.rpc("credit_summary");
  if (error) {
    console.error("credit summary error:", error);
    return null;
  }
  return data as CreditSummary;
}

const PLAN_NAMES: Record<string, string> = {
  trial: "Trial",
  basic: "Basic",
  plus: "Plus",
  pro: "Pro",
};

export function planLabel(code: string | null): string {
  if (!code) return "—";
  return PLAN_NAMES[code] ?? code;
}
