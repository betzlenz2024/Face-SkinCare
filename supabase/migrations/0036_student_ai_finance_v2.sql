-- ---------------------------------------------------------------------------
-- 0036 — Student AI: mas detalyadong finance summary
--
-- Kapareho ng 0031 pero may hiwalay na:
--   * kita kada plan at kada paraan ng bayad
--   * totoong gastos sa provider (USD) kumpara sa hold na budget
--   * token usage (input/output/reasoning)
--   * variance at naka-pending na request
--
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
  v_credits_released bigint;
  v_credits_outstanding bigint;
  v_active_subs integer;
  v_trials integer;
  v_failed_jobs integer;
  v_unknown integer;
  v_budget_limit bigint;
  v_budget_committed bigint;
  v_revenue_series jsonb;
  v_spend_series jsonb;
  v_by_plan jsonb;
  v_gcash_centavos bigint;
  v_gooddollar_centavos bigint;
  v_actual_usd_micros bigint;
  v_actual_php_micros bigint;
  v_calls bigint;
  v_variance_units bigint;
  v_variance_requests integer;
  v_paused boolean;
  v_trial_used integer;
  v_trial_slots integer;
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
    coalesce(sum(amount_php_centavos) filter (where method = 'gcash'), 0),
    coalesce(sum(amount_php_centavos) filter (where method = 'gooddollar'), 0)
  into v_gcash_centavos, v_gooddollar_centavos
  from public.payment_orders
  where created_at >= v_since and status = 'activated';

  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.centavos desc), '[]'::jsonb)
  into v_by_plan
  from (
    select pv.plan_code,
           count(*)::bigint as orders,
           sum(po.amount_php_centavos)::bigint as centavos
      from public.payment_orders po
      join public.plan_versions pv on pv.id = po.plan_version_id
     where po.status = 'activated' and po.created_at >= v_since
     group by pv.plan_code
  ) t;

  select
    coalesce(sum(php_micros) filter (where kind = 'spend'), 0),
    coalesce(sum(php_micros) filter (where kind in ('reserve', 'release')), 0)
  into v_spend_micros, v_reserved_micros
  from public.budget_entries
  where created_at >= v_since;

  select
    coalesce(sum(units) filter (where kind = 'grant'), 0),
    coalesce(-sum(units) filter (where kind = 'consume'), 0),
    coalesce(sum(units) filter (where kind = 'release'), 0)
  into v_credits_granted, v_credits_consumed, v_credits_released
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

  select
    coalesce(sum(actual_usd_micros), 0),
    coalesce(sum(actual_php_micros), 0),
    coalesce(sum(variance_units), 0),
    count(*) filter (where variance_units > 0)
  into v_actual_usd_micros, v_actual_php_micros, v_variance_units, v_variance_requests
  from public.usage_requests
  where created_at >= v_since and status = 'settled';

  select
    coalesce(sum(calls), 0)
  into v_calls
  from public.usage_requests
  where created_at >= v_since and status = 'settled';

  select coalesce((value #>> '{}')::boolean, false)
  into v_paused
  from public.platform_settings where key = 'ai_paused';

  select coalesce(sum(slots_used), 0), coalesce(sum(slots), 0)
  into v_trial_used, v_trial_slots
  from public.trial_campaigns where active;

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
    'revenue_gcash_centavos', v_gcash_centavos,
    'revenue_gooddollar_centavos', v_gooddollar_centavos,
    'revenue_by_plan', v_by_plan,
    'spend_micros', v_spend_micros,
    'actual_php_micros', v_actual_php_micros,
    'actual_usd_micros', v_actual_usd_micros,
    'reserved_micros', v_reserved_micros,
    'margin_micros', v_revenue_centavos * 10000 - v_spend_micros,
    'margin_actual_micros', v_revenue_centavos * 10000 - v_actual_php_micros,
    'orders_activated', v_activated,
    'orders_pending', v_pending,
    'orders_declined', v_declined,
    'credits_granted', v_credits_granted,
    'credits_consumed', v_credits_consumed,
    'credits_released', v_credits_released,
    'credits_outstanding', v_credits_outstanding,
    'calls', v_calls,
    'variance_units', v_variance_units,
    'variance_requests', v_variance_requests,
    'ai_paused', coalesce(v_paused, false),
    'trial_slots_used', v_trial_used,
    'trial_slots', v_trial_slots,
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
