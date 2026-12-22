-- ---------------------------------------------------------------------------
-- 0039 — Student AI: token usage sa ledger at AI usage summary
--
-- Ano ang nasa migration na ito:
--   1. Naka-store na ang input/output/reasoning tokens kada request, kaya
--      may totoong numero ang admin finance page (hindi lang tantiya).
--   2. Kasama ang reasoning tokens sa binabayarang output.
--   3. Bagong `ai_usage_summary(days)` para sa dashboard: estimated vs actual,
--      tokens, reserved/consumed/released credits, at obligations.
--
-- Idempotent: ligtas ulitin. Forward-only: walang ginalaw na lumang record.
-- ---------------------------------------------------------------------------

-- 1. Token columns ---------------------------------------------------------
alter table public.usage_requests
  add column if not exists input_tokens integer,
  add column if not exists output_tokens integer,
  add column if not exists reasoning_tokens integer not null default 0;

-- 2. Settlement na may token record ---------------------------------------
-- Bagong signature (may p_reasoning_tokens), kaya kailangang i-drop ang luma
-- para walang ambiguous na overload.
drop function if exists public.settle_credits(uuid, integer, integer, text);

create or replace function public.settle_credits(
  p_usage_id uuid,
  p_actual_input_tokens integer,
  p_actual_output_tokens integer,
  p_provider_request_id text default null,
  p_reasoning_tokens integer default 0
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
  v_output integer := greatest(p_actual_output_tokens, 0) + greatest(p_reasoning_tokens, 0);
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
    v_output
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
      input_tokens = greatest(p_actual_input_tokens, 0),
      output_tokens = greatest(p_actual_output_tokens, 0),
      reasoning_tokens = greatest(p_reasoning_tokens, 0),
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units,
    'actual_units', v_charged,
    'actual_php_micros', v_actual_cap,
    'variance_units', greatest(v_actual_credits - v_usage.reserved_units, 0)
  );
end $$;

-- 3. USD settlement na may token record -----------------------------------
drop function if exists public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text);

create or replace function public.settle_credits_usd(
  p_usage_id uuid,
  p_usd_micros bigint,
  p_input_tokens integer,
  p_output_tokens integer,
  p_calls integer default 1,
  p_provider_request_id text default null,
  p_source text default 'provider_reported',
  p_reasoning_tokens integer default 0
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_rate public.model_rates%rowtype;
  v_php_micros bigint;
  v_actual_credits integer;
  v_available integer;
  v_charged integer;
  v_variance integer := 0;
  v_period uuid;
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

  v_php_micros := ceil(
    greatest(p_usd_micros, 0) * v_rate.usd_to_php * (1 + v_rate.buffer_ratio)
  )::bigint;

  v_actual_credits := public.credits_for_php(v_php_micros, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, 'settle');

  v_available := public.lot_available(v_usage.lot_id);
  v_charged := least(v_actual_credits, v_available);

  if v_actual_credits > v_usage.reserved_units then
    v_variance := v_actual_credits - v_usage.reserved_units;
  end if;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'consume', -v_charged, v_usage.id,
          'consume:' || v_usage.id,
          case when v_variance > 0 then 'settle:variance' else 'settle' end);

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'settled',
      actual_units = v_charged,
      actual_php_micros = v_php_micros,
      actual_usd_micros = greatest(p_usd_micros, 0),
      variance_units = v_variance,
      calls = greatest(p_calls, 1),
      usage_source = p_source,
      input_tokens = greatest(p_input_tokens, 0),
      output_tokens = greatest(p_output_tokens, 0),
      reasoning_tokens = greatest(p_reasoning_tokens, 0),
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  -- Lumampas sa hold: i-record at i-pause ang AI hanggang may mag-review.
  if v_variance > 0 then
    insert into public.audit_events (actor, action, target, after_data)
    values (v_usage.user_id, 'credit_variance', p_usage_id::text,
            jsonb_build_object(
              'reserved_units', v_usage.reserved_units,
              'actual_units', v_actual_credits,
              'variance_units', v_variance,
              'actual_usd_micros', p_usd_micros,
              'provider_request_id', p_provider_request_id
            ));
    insert into public.platform_settings (key, value)
    values ('ai_paused', 'true'::jsonb)
    on conflict (key) do update set value = 'true'::jsonb;
  end if;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units,
    'actual_units', v_charged,
    'actual_php_micros', v_php_micros,
    'variance_units', v_variance
  );
end $$;

-- 4. AI usage summary para sa admin --------------------------------------
-- Hiwalay sa finance_summary() para hindi ginalaw ang revenue numbers.
create or replace function public.ai_usage_summary(p_days integer default 30)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz;
  v_input bigint;
  v_output bigint;
  v_reasoning bigint;
  v_calls bigint;
  v_requests bigint;
  v_unknown bigint;
  v_estimated_php bigint;
  v_actual_php bigint;
  v_actual_usd bigint;
  v_reserved bigint;
  v_consumed bigint;
  v_released bigint;
  v_outstanding bigint;
  v_paused boolean;
begin
  if not public.is_admin() then
    raise exception 'ai_usage_summary: admin only' using errcode = '42501';
  end if;

  v_since := now() - make_interval(days => greatest(least(coalesce(p_days, 30), 365), 1));

  select
    coalesce(sum(coalesce(input_tokens, 0)), 0),
    coalesce(sum(coalesce(output_tokens, 0)), 0),
    coalesce(sum(reasoning_tokens), 0),
    coalesce(sum(calls), 0),
    count(*),
    count(*) filter (where usage_source = 'unknown'),
    coalesce(sum(cap_php_micros) filter (where status = 'settled'), 0),
    coalesce(sum(actual_php_micros) filter (where status = 'settled'), 0),
    coalesce(sum(actual_usd_micros) filter (where status = 'settled'), 0)
  into v_input, v_output, v_reasoning, v_calls, v_requests, v_unknown,
       v_estimated_php, v_actual_php, v_actual_usd
  from public.usage_requests
  where created_at >= v_since;

  select
    coalesce(sum(reserved_units) filter (where status in ('reserved', 'in_flight')), 0),
    coalesce(sum(actual_units) filter (where status = 'settled'), 0),
    coalesce(sum(reserved_units) filter (where status = 'released'), 0)
  into v_reserved, v_consumed, v_released
  from public.usage_requests
  where created_at >= v_since;

  select coalesce(sum(public.lot_available(id)), 0)
  into v_outstanding
  from public.credit_lots
  where expires_at > now();

  select coalesce((value)::text::boolean, false) into v_paused
  from public.platform_settings where key = 'ai_paused';

  return jsonb_build_object(
    'ok', true,
    'days', greatest(least(coalesce(p_days, 30), 365), 1),
    'requests', v_requests,
    'calls', v_calls,
    'input_tokens', v_input,
    'output_tokens', v_output,
    'reasoning_tokens', v_reasoning,
    'unknown_usage', v_unknown,
    'estimated_php_micros', v_estimated_php,
    'actual_php_micros', v_actual_php,
    'actual_usd_micros', v_actual_usd,
    'reserved_credits', v_reserved,
    'consumed_credits', v_consumed,
    'released_credits', v_released,
    'outstanding_credits', v_outstanding,
    'ai_paused', coalesce(v_paused, false)
  );
end $$;

-- 5. Grants ---------------------------------------------------------------
revoke all on function public.settle_credits(uuid, integer, integer, text, integer)
  from public, anon, authenticated;
revoke all on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text, integer)
  from public, anon, authenticated;
revoke all on function public.ai_usage_summary(integer) from public, anon, authenticated;

grant execute on function public.settle_credits(uuid, integer, integer, text, integer) to service_role;
grant execute on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text, integer) to service_role;
grant execute on function public.ai_usage_summary(integer) to authenticated, service_role;
