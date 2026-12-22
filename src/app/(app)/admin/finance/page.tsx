import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { marginPercent, phpFromCentavos, phpFromMicros } from "@/lib/money";

type Series = { day: string; value: number }[];

type Summary = {
  ok: boolean;
  revenue_centavos: number;
  spend_micros: number;
  reserved_micros: number;
  margin_micros: number;
  orders_activated: number;
  orders_pending: number;
  orders_declined: number;
  credits_granted: number;
  credits_consumed: number;
  credits_outstanding: number;
  active_subscriptions: number;
  active_trials: number;
  failed_jobs: number;
  unknown_usage: number;
  budget_limit_micros: number | null;
  budget_committed_micros: number;
  revenue_series: Series;
  spend_series: Series;
  revenue_gcash_centavos?: number;
  revenue_gooddollar_centavos?: number;
  revenue_by_plan?: { plan_code: string; orders: number; centavos: number }[];
  actual_php_micros?: number;
  actual_usd_micros?: number;
  margin_actual_micros?: number;
  credits_released?: number;
  calls?: number;
  variance_units?: number;
  variance_requests?: number;
  ai_paused?: boolean;
  trial_slots_used?: number;
  trial_slots?: number;
};

type AiUsage = {
  requests?: number;
  calls?: number;
  input_tokens?: number;
  output_tokens?: number;
  reasoning_tokens?: number;
  unknown_usage?: number;
  estimated_php_micros?: number;
  actual_php_micros?: number;
  actual_usd_micros?: number;
  reserved_credits?: number;
  consumed_credits?: number;
  released_credits?: number;
  outstanding_credits?: number;
  ai_paused?: boolean;
};

function tokens(n: number | undefined): string {
  const value = n ?? 0;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default async function AdminFinancePage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) redirect("/assistant");

  const [{ data, error }, { data: usageData }] = await Promise.all([
    supabase.rpc("finance_summary", { p_days: 30 }),
    supabase.rpc("ai_usage_summary", { p_days: 30 }),
  ]);
  const summary = data as Summary | null;
  const usage = usageData as AiUsage | null;

  if (error || !summary) {
    return (
      <div className="mx-auto max-w-4xl">
        <p className="text-sm text-destructive">
          {localized(language, "The finance summary is not available yet.", "Wala pa ang finance summary.")}
        </p>
      </div>
    );
  }

  const margin = marginPercent(summary.revenue_centavos, summary.spend_micros);
  const budgetUsed =
    summary.budget_limit_micros && summary.budget_limit_micros > 0
      ? Math.round((summary.budget_committed_micros / summary.budget_limit_micros) * 100)
      : null;

  const spendByDay = new Map(summary.spend_series.map((d) => [d.day.slice(0, 10), d.value]));
  const days = summary.revenue_series
    .map((d) => ({
      day: d.day.slice(0, 10),
      revenue: d.value,
      spend: spendByDay.get(d.day.slice(0, 10)) ?? 0,
    }))
    .slice(-14);
  const maxDay = Math.max(1, ...days.map((d) => Math.max(d.revenue * 10_000, d.spend)));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">
          {localized(language, "Finance", "Panalapi")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "Last 30 days.", "Huling 30 araw.")}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={localized(language, "Revenue", "Kita")}
          value={phpFromCentavos(summary.revenue_centavos)}
          hint={`${summary.orders_activated} ${localized(language, "orders", "order")}`}
        />
        <Stat
          label={localized(language, "Provider spend", "Gastos sa provider")}
          value={phpFromMicros(summary.spend_micros)}
          hint={`${phpFromMicros(summary.reserved_micros)} ${localized(language, "held", "nakareserba")}`}
        />
        <Stat
          label={localized(language, "Gross margin", "Gross margin")}
          value={phpFromMicros(summary.margin_micros)}
          hint={margin === null ? "—" : `${margin}%`}
        />
        <Stat
          label={localized(language, "Credits outstanding", "Credits na nakabitin")}
          value={String(summary.credits_outstanding)}
          hint={`${summary.credits_consumed} ${localized(language, "used", "nagamit")}`}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={localized(language, "Active plans", "Aktibong plan")} value={String(summary.active_subscriptions)} />
        <Stat label={localized(language, "Active trials", "Aktibong trial")} value={String(summary.active_trials)} />
        <Stat
          label={localized(language, "Pending review", "Naghihintay ng review")}
          value={String(summary.orders_pending)}
          hint={`${summary.orders_declined} ${localized(language, "declined", "tinanggihan")}`}
        />
      </div>

      {summary.ai_paused && (
        <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
          <div>
            <p className="font-medium">{localized(language, "AI is paused", "Naka-pause ang AI")}</p>
            <p className="text-muted-foreground">
              {localized(
                language,
                "A verified cost exceeded its reservation. Review the variance before resuming, then set platform_settings.ai_paused to false.",
                "May totoong gastos na lumampas sa reserbang hold. Suriin ang variance bago magpatuloy, tapos gawing false ang platform_settings.ai_paused.",
              )}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={localized(language, "Actual provider spend", "Totoong gastos")}
          value={phpFromMicros(summary.actual_php_micros ?? 0)}
          hint={`$${(((summary.actual_usd_micros ?? 0) / 1_000_000)).toFixed(4)} USD`}
        />
        <Stat
          label={localized(language, "Actual margin", "Totoong margin")}
          value={phpFromMicros(summary.margin_actual_micros ?? summary.margin_micros)}
          hint={`${summary.calls ?? 0} ${localized(language, "provider calls", "tawag sa provider")}`}
        />
        <Stat
          label={localized(language, "Variance", "Variance")}
          value={String(summary.variance_units ?? 0)}
          hint={`${summary.variance_requests ?? 0} ${localized(language, "request(s)", "request")}`}
        />
        <Stat
          label={localized(language, "Trial slots", "Trial slots")}
          value={`${summary.trial_slots_used ?? 0} / ${summary.trial_slots ?? 0}`}
          hint={`${summary.credits_released ?? 0} ${localized(language, "credits released", "credits na naibalik")}`}
        />
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {localized(language, "Revenue by plan", "Kita kada plan")}
        </p>
        <div className="mt-2 space-y-1 text-sm">
          {(summary.revenue_by_plan ?? []).length === 0 ? (
            <p className="text-muted-foreground">—</p>
          ) : (
            (summary.revenue_by_plan ?? []).map((row) => (
              <div key={row.plan_code} className="flex justify-between">
                <span className="capitalize">{row.plan_code}</span>
                <span>
                  {phpFromCentavos(row.centavos)} · {row.orders} {localized(language, "orders", "order")}
                </span>
              </div>
            ))
          )}
          <div className="mt-2 flex justify-between border-t border-border pt-2 text-xs text-muted-foreground">
            <span>GCash</span>
            <span>{phpFromCentavos(summary.revenue_gcash_centavos ?? 0)}</span>
          </div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>GoodDollar</span>
            <span>{phpFromCentavos(summary.revenue_gooddollar_centavos ?? 0)}</span>
          </div>
        </div>
      </div>

      {(summary.orders_pending > 0 || summary.failed_jobs > 0 || summary.unknown_usage > 0) && (
        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            {localized(language, "Needs attention", "Kailangan ng pansin")}
          </p>
          <ul className="space-y-1 text-sm text-muted-foreground">
            {summary.orders_pending > 0 && (
              <li>
                {summary.orders_pending} {localized(language, "payment(s) waiting for review", "bayad na naghihintay ng review")}
                {" — "}
                <Link href="/admin/orders" className="inline-flex items-center gap-1 underline underline-offset-2">
                  {localized(language, "review", "tingnan")} <ArrowRight className="h-3 w-3" />
                </Link>
              </li>
            )}
            {summary.failed_jobs > 0 && (
              <li>{summary.failed_jobs} {localized(language, "failed job(s)", "job na bigo")}</li>
            )}
            {summary.unknown_usage > 0 && (
              <li>{summary.unknown_usage} {localized(language, "request(s) with unknown cost", "request na hindi alam ang gastos")}</li>
            )}
          </ul>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-medium">{localized(language, "Monthly provider budget", "Buwanang budget sa provider")}</p>
        {budgetUsed === null ? (
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(language, "No budget period configured yet.", "Wala pang budget period.")}
          </p>
        ) : (
          <>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full ${budgetUsed >= 90 ? "bg-destructive" : budgetUsed >= 70 ? "bg-amber-500" : "bg-primary"}`}
                style={{ width: `${Math.min(budgetUsed, 100)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {phpFromMicros(summary.budget_committed_micros)} /{" "}
              {phpFromMicros(summary.budget_limit_micros ?? 0)} ({budgetUsed}%)
            </p>
          </>
        )}
      </div>

      {usage && (
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-sm font-medium">{localized(language, "AI usage", "Paggamit ng AI")}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {localized(
              language,
              "Estimated is the padded credit budget; actual is what the provider charged.",
              "Ang estimated ay ang naka-buffer na credit budget; ang actual ang sinisingil ng provider.",
            )}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label={localized(language, "Input tokens", "Input tokens")}
              value={tokens(usage.input_tokens)}
              hint={`${usage.requests ?? 0} ${localized(language, "requests", "request")} · ${usage.calls ?? 0} ${localized(language, "calls", "tawag")}`}
            />
            <Stat
              label={localized(language, "Output tokens", "Output tokens")}
              value={tokens(usage.output_tokens)}
              hint={`${tokens(usage.reasoning_tokens)} ${localized(language, "reasoning", "reasoning")}`}
            />
            <Stat
              label={localized(language, "Estimated cost", "Tantiyang gastos")}
              value={phpFromMicros(usage.estimated_php_micros ?? 0)}
              hint={localized(language, "padded hold", "may buffer na hold")}
            />
            <Stat
              label={localized(language, "Actual cost", "Totoong gastos")}
              value={phpFromMicros(usage.actual_php_micros ?? 0)}
              hint={`$${(((usage.actual_usd_micros ?? 0) / 1_000_000)).toFixed(4)} USD`}
            />
            <Stat
              label={localized(language, "Reserved credits", "Nakareserbang credits")}
              value={String(usage.reserved_credits ?? 0)}
              hint={localized(language, "still in flight", "hindi pa settled")}
            />
            <Stat
              label={localized(language, "Consumed credits", "Nagamit na credits")}
              value={String(usage.consumed_credits ?? 0)}
              hint={`${usage.released_credits ?? 0} ${localized(language, "released", "naibalik")}`}
            />
            <Stat
              label={localized(language, "Credit obligation", "Obligasyon sa credits")}
              value={String(usage.outstanding_credits ?? 0)}
              hint={localized(language, "unspent paid credits", "hindi pa nagagamit")}
            />
            <Stat
              label={localized(language, "Unreconciled", "Hindi pa reconciled")}
              value={String(usage.unknown_usage ?? 0)}
              hint={usage.ai_paused ? localized(language, "AI paused", "Naka-pause ang AI") : localized(language, "AI running", "Tumatakbo ang AI")}
            />
          </div>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-medium">{localized(language, "Daily revenue", "Araw-araw na kita")}</p>
        {days.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(language, "No paid orders yet.", "Wala pang bayad na order.")}
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {days.map((d) => (
              <li key={d.day} className="flex items-center gap-3 text-xs">
                <span className="w-20 shrink-0 text-muted-foreground">{d.day.slice(5)}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full bg-primary"
                    style={{ width: `${Math.round((d.revenue * 10_000 / maxDay) * 100)}%` }}
                  />
                </span>
                <span className="w-20 shrink-0 text-right font-medium">{phpFromCentavos(d.revenue)}</span>
                <span className="w-20 shrink-0 text-right text-muted-foreground">-{phpFromMicros(d.spend)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
