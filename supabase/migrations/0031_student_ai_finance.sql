-- ---------------------------------------------------------------------------
-- 0031 — Student AI: finance_summary() para sa admin
--
-- Isang tawag para sa dashboard: kita, gastos sa provider, margin, pending,
-- credits na nakabitin, at ang mga senyales ng problema.
--
-- Ang kita ay centavos; ang gastos ay micro-PHP. 1 centavo = 10,000 micros.
-- Admin lang.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create or replace function public.finance_summary(p_days integer default 30)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(least(coalesce(p_days, 30), 365), 1));
  v_revenue_centavos bigint;
  v_activated integer;
  v_pending integer;
  v_declined integer;
  v_spend_micros bigint;
  v_reserved_micros bigint;
  v_credits_granted bigint;
  v_credits_consumed bigint;
  v_credits_outstanding bigint;
  v_active_subs integer;
  v_trials integer;
  v_failed_jobs integer;
  v_unknown integer;
  v_budget_limit bigint;
  v_budget_committed bigint;
  v_revenue_series jsonb;
  v_spend_series jsonb;
begin
  if not public.is_admin() then
    raise exception 'finance_summary: admin only' using errcode = '42501';
  end if;

  select
    coalesce(sum(amount_php_centavos) filter (where status = 'activated'), 0),
    count(*) filter (where status = 'activated'),
    count(*) filter (where status = 'pending_review'),
    count(*) filter (where status = 'declined')
  into v_revenue_centavos, v_activated, v_pending, v_declined
  from public.payment_orders
  where created_at >= v_since;

  select
    coalesce(sum(php_micros) filter (where kind = 'spend'), 0),
    coalesce(sum(php_micros) filter (where kind in ('reserve', 'release')), 0)
  into v_spend_micros, v_reserved_micros
  from public.budget_entries
  where created_at >= v_since;

  select
    coalesce(sum(units) filter (where kind = 'grant'), 0),
    coalesce(-sum(units) filter (where kind = 'consume'), 0)
  into v_credits_granted, v_credits_consumed
  from public.credit_entries
  where created_at >= v_since;

  select coalesce(sum(e.units), 0)
  into v_credits_outstanding
  from public.credit_lots l
  join public.credit_entries e on e.lot_id = l.id
  where l.expires_at > now();

  select count(*) into v_active_subs
  from public.subscriptions where status = 'active' and ends_at > now();

  select count(*) into v_trials
  from public.trial_grants where expires_at > now();

  select count(*) into v_failed_jobs
  from public.jobs where state in ('failed', 'dead');

  select count(*) into v_unknown
  from public.usage_requests where status = 'unknown';

  select p.limit_php_micros, coalesce(sum(e.php_micros), 0)
  into v_budget_limit, v_budget_committed
  from public.budget_periods p
  left join public.budget_entries e on e.period_id = p.id
  where p.scope = 'global'
    and now() between p.period_start and p.period_end
  group by p.id, p.limit_php_micros
  order by p.period_start desc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'value', value) order by day), '[]'::jsonb)
  into v_revenue_series
  from (
    select date_trunc('day', created_at) as day, sum(amount_php_centavos)::bigint as value
    from public.payment_orders
    where status = 'activated' and created_at >= v_since
    group by 1
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'value', value) order by day), '[]'::jsonb)
  into v_spend_series
  from (
    select date_trunc('day', created_at) as day, sum(php_micros)::bigint as value
    from public.budget_entries
    where kind = 'spend' and created_at >= v_since
    group by 1
  ) t;

  return jsonb_build_object(
    'ok', true,
    'days', greatest(least(coalesce(p_days, 30), 365), 1),
    'revenue_centavos', v_revenue_centavos,
    'spend_micros', v_spend_micros,
    'reserved_micros', v_reserved_micros,
    'margin_micros', v_revenue_centavos * 10000 - v_spend_micros,
    'orders_activated', v_activated,
    'orders_pending', v_pending,
    'orders_declined', v_declined,
    'credits_granted', v_credits_granted,
    'credits_consumed', v_credits_consumed,
    'credits_outstanding', v_credits_outstanding,
    'active_subscriptions', v_active_subs,
    'active_trials', v_trials,
    'failed_jobs', v_failed_jobs,
    'unknown_usage', v_unknown,
    'budget_limit_micros', v_budget_limit,
    'budget_committed_micros', v_budget_committed,
    'revenue_series', v_revenue_series,
    'spend_series', v_spend_series
  );
end $$;

revoke all on function public.finance_summary(integer) from public, anon;
grant execute on function public.finance_summary(integer) to authenticated, service_role;
