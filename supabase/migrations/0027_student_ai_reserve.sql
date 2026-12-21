-- ---------------------------------------------------------------------------
-- 0027 — Student AI: reserve, settle at release ng credits
--
-- Bago magpadala ng AI request, nagre-reserve muna: hold sa credit lot at
-- hold sa provider budget. Pagkatapos ng request, ini-settle ang totoong
-- gastos at ibinabalik ang sobra. Kapag nabigo, release.
--
-- Isang request = isang usage_requests row. Idempotent ang lahat ng tawag.
-- Idempotent din ang migration: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Settings ------------------------------------------------------------
create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (key, value) values
  ('global_monthly_budget_php_micros', '2000000000'::jsonb),
  ('trial_monthly_budget_php_micros', '300000000'::jsonb),
  ('max_concurrent_requests', '2'::jsonb)
on conflict (key) do nothing;

alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from anon, authenticated;
grant all on public.platform_settings to service_role;

-- 2. Rate card (verify these numbers against the provider invoice) --------
insert into public.model_rates (
  provider, model, version,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openai', 'gpt-4o-mini', 1, 0.15, 0.60, null, 16384, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;

-- 3. Helpers -------------------------------------------------------------
create or replace function public.cost_php_micros(
  p_rate_id uuid,
  p_input_tokens integer,
  p_output_tokens integer
) returns bigint
language sql stable as $$
  select ceil(
    ((p_input_tokens * r.input_usd_per_mtok + p_output_tokens * r.output_usd_per_mtok) / 1000000.0)
    * r.usd_to_php * 1000000 * (1 + r.buffer_ratio)
  )::bigint
  from public.model_rates r
  where r.id = p_rate_id
$$;

create or replace function public.credits_for_php(
  p_php_micros bigint,
  p_php_per_credit_micros bigint
) returns integer
language sql immutable as $$
  select greatest(1, ceil(p_php_micros::numeric / greatest(p_php_per_credit_micros, 1))::integer)
$$;

create or replace function public.lot_available(p_lot_id uuid)
returns integer
language sql stable as $$
  select coalesce(sum(units), 0)::integer
  from public.credit_entries
  where lot_id = p_lot_id
$$;

/** Gagawa ng budget period para sa kasalukuyang buwan kung wala pa. */
create or replace function public.ensure_budget_period(p_scope text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_start timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  v_end timestamptz := v_start + interval '1 month';
  v_limit bigint;
  v_id uuid;
begin
  select id into v_id
  from public.budget_periods
  where scope = p_scope and period_start = v_start;

  if v_id is not null then
    return v_id;
  end if;

  select (value #>> '{}')::bigint into v_limit
  from public.platform_settings
  where key = p_scope || '_monthly_budget_php_micros';

  if v_limit is null then
    raise exception 'budget limit not configured for scope %', p_scope;
  end if;

  insert into public.budget_periods (scope, period_start, period_end, limit_php_micros)
  values (p_scope, v_start, v_end, v_limit)
  on conflict (scope, period_start) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id
    from public.budget_periods
    where scope = p_scope and period_start = v_start;
  end if;

  return v_id;
end $$;

-- 4. Reserve -------------------------------------------------------------
create or replace function public.reserve_credits(
  p_user_id uuid,
  p_rate_id uuid,
  p_input_tokens integer,
  p_max_output_tokens integer,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_caller uuid := auth.uid();
  v_rate public.model_rates%rowtype;
  v_cap bigint;
  v_credits integer;
  v_lot uuid;
  v_candidate uuid;
  v_available integer;
  v_usage public.usage_requests%rowtype;
  v_period uuid;
  v_limit bigint;
  v_committed bigint;
  v_in_flight integer;
  v_max_in_flight integer;
begin
  if v_caller is not null and v_caller <> p_user_id then
    raise exception 'reserve_credits: user mismatch' using errcode = '42501';
  end if;

  -- Replay: parehong key, parehong sagot.
  select * into v_usage
  from public.usage_requests
  where user_id = p_user_id and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'usage_id', v_usage.id,
      'status', v_usage.status, 'reserved_units', v_usage.reserved_units,
      'cap_php_micros', v_usage.cap_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = p_rate_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_rate');
  end if;

  if p_input_tokens < 0 or p_max_output_tokens <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  v_cap := public.cost_php_micros(p_rate_id, p_input_tokens, p_max_output_tokens);
  v_credits := public.credits_for_php(v_cap, v_rate.php_per_credit_micros);

  select coalesce((select (value #>> '{}')::integer
                   from public.platform_settings
                   where key = 'max_concurrent_requests'), 2)
  into v_max_in_flight;

  select count(*) into v_in_flight
  from public.usage_requests
  where user_id = p_user_id and status in ('reserved', 'in_flight');

  if v_in_flight >= v_max_in_flight then
    return jsonb_build_object('ok', false, 'reason', 'too_many_in_flight');
  end if;

  -- Pinakamaagang mag-expire na lot na may sapat na credits.
  v_lot := null;
  for v_candidate in
    select id from public.credit_lots
    where user_id = p_user_id and expires_at > now()
    order by expires_at
  loop
    perform 1 from public.credit_lots where id = v_candidate for update;
    v_available := public.lot_available(v_candidate);
    if v_available >= v_credits then
      v_lot := v_candidate;
      exit;
    end if;
  end loop;

  if v_lot is null then
    return jsonb_build_object(
      'ok', false, 'reason', 'insufficient_credits', 'required_units', v_credits
    );
  end if;

  v_period := public.ensure_budget_period('global');
  select limit_php_micros into v_limit
  from public.budget_periods where id = v_period for update;

  select coalesce(sum(php_micros), 0) into v_committed
  from public.budget_entries where period_id = v_period;

  if v_committed + v_cap > v_limit then
    return jsonb_build_object('ok', false, 'reason', 'budget_exhausted');
  end if;

  insert into public.usage_requests (
    user_id, model_rate_id, lot_id, status,
    reserved_units, cap_php_micros, idempotency_key
  ) values (
    p_user_id, p_rate_id, v_lot, 'reserved',
    v_credits, v_cap, p_idempotency_key
  ) returning * into v_usage;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_lot, 'hold', -v_credits, v_usage.id, 'hold:' || v_usage.id, 'reserve');

  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'reserve', v_cap, v_usage.id);

  return jsonb_build_object(
    'ok', true, 'replay', false, 'usage_id', v_usage.id, 'status', v_usage.status,
    'reserved_units', v_credits, 'cap_php_micros', v_cap, 'lot_id', v_lot
  );
end $$;

-- 5. Settle --------------------------------------------------------------
create or replace function public.settle_credits(
  p_usage_id uuid,
  p_actual_input_tokens integer,
  p_actual_output_tokens integer,
  p_provider_request_id text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_rate public.model_rates%rowtype;
  v_actual_cap bigint;
  v_actual_credits integer;
  v_available integer;
  v_charged integer;
  v_period uuid;
  v_variance boolean := false;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', v_usage.status,
      'actual_units', v_usage.actual_units, 'actual_php_micros', v_usage.actual_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = v_usage.model_rate_id;

  v_actual_cap := public.cost_php_micros(
    v_usage.model_rate_id,
    greatest(p_actual_input_tokens, 0),
    greatest(p_actual_output_tokens, 0)
  );
  v_actual_credits := public.credits_for_php(v_actual_cap, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  -- Ibinalik ang buong hold, tapos sinisingil ang totoong gastos.
  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, 'settle');

  v_available := public.lot_available(v_usage.lot_id);
  v_charged := least(v_actual_credits, v_available);

  if v_charged < v_actual_credits then
    v_variance := true;
  end if;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'consume', -v_charged, v_usage.id,
          'consume:' || v_usage.id, case when v_variance then 'settle:variance' else 'settle' end);

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_actual_cap, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'settled',
      actual_units = v_charged,
      actual_php_micros = v_actual_cap,
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units, 'actual_units', v_charged,
    'actual_php_micros', v_actual_cap, 'variance', v_variance
  );
end $$;

-- 6. Release -------------------------------------------------------------
create or replace function public.release_credits(
  p_usage_id uuid,
  p_reason text default 'provider_error'
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_period uuid;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object('ok', true, 'replay', true, 'status', v_usage.status);
  end if;

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, left(coalesce(p_reason, 'release'), 120))
  on conflict (idempotency_key) do nothing;

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'released', updated_at = now()
  where id = p_usage_id;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'released',
    'released_units', v_usage.reserved_units
  );
end $$;

-- 7. Trial claim ---------------------------------------------------------
create or replace function public.claim_trial_credits()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_campaign public.trial_campaigns%rowtype;
  v_plan public.plan_versions%rowtype;
  v_grant uuid;
  v_lot uuid;
  v_expires timestamptz;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  if exists (select 1 from public.trial_grants where user_id = v_user) then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;

  select * into v_campaign
  from public.trial_campaigns
  where active
  order by created_at
  limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_campaign');
  end if;

  if v_campaign.slots_used >= v_campaign.slots then
    return jsonb_build_object('ok', false, 'reason', 'campaign_full');
  end if;

  select * into v_plan
  from public.plan_versions
  where plan_code = 'trial'
  order by version desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_trial_plan');
  end if;

  v_expires := now() + make_interval(days => v_plan.ttl_days);

  insert into public.trial_grants (
    user_id, campaign_id, plan_version_id, expires_at, budget_hold_php_micros
  ) values (
    v_user, v_campaign.id, v_plan.id, v_expires, 0
  ) returning id into v_grant;

  insert into public.credit_lots (user_id, trial_grant_id, granted, expires_at)
  values (v_user, v_grant, v_plan.credits, v_expires)
  returning id into v_lot;

  insert into public.credit_entries (lot_id, kind, units, idempotency_key, reason)
  values (v_lot, 'grant', v_plan.credits, 'trial-grant:' || v_user, 'trial');

  update public.trial_campaigns
  set slots_used = slots_used + 1
  where id = v_campaign.id;

  return jsonb_build_object(
    'ok', true, 'credits', v_plan.credits, 'lot_id', v_lot, 'expires_at', v_expires
  );
end $$;

-- 8. Access --------------------------------------------------------------
revoke all on function public.reserve_credits(uuid, uuid, integer, integer, text) from public, anon;
revoke all on function public.settle_credits(uuid, integer, integer, text) from public, anon;
revoke all on function public.release_credits(uuid, text) from public, anon;
revoke all on function public.ensure_budget_period(text) from public, anon, authenticated;
revoke all on function public.cost_php_micros(uuid, integer, integer) from public, anon;
revoke all on function public.credits_for_php(bigint, bigint) from public, anon;
revoke all on function public.lot_available(uuid) from public, anon;

grant execute on function public.reserve_credits(uuid, uuid, integer, integer, text) to authenticated, service_role;
grant execute on function public.settle_credits(uuid, integer, integer, text) to authenticated, service_role;
grant execute on function public.release_credits(uuid, text) to authenticated, service_role;
grant execute on function public.cost_php_micros(uuid, integer, integer) to authenticated, service_role;
grant execute on function public.credits_for_php(bigint, bigint) to authenticated, service_role;
grant execute on function public.lot_available(uuid) to authenticated, service_role;

revoke all on function public.claim_trial_credits() from public, anon;
grant execute on function public.claim_trial_credits() to authenticated, service_role;
