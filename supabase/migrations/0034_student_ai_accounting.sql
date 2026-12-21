-- ---------------------------------------------------------------------------
-- 0034 — Student AI: accounting hardening
--
-- Apat na bagay:
--   1. Ang totoong gastos (USD mula sa provider) ang sinusuri, hindi tantiya.
--   2. Kapag lumampas ang gastos sa hold, may variance record at pause.
--   3. Kapag hindi tiyak ang usage, 'unknown' — hindi "libre".
--   4. Ang money RPCs ay service_role lang. Hindi pwedeng tawagan ng browser.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Mga bagong column -----------------------------------------------------
alter table public.usage_requests
  add column if not exists actual_usd_micros bigint,
  add column if not exists variance_units integer not null default 0,
  add column if not exists calls integer not null default 1,
  add column if not exists usage_source text not null default 'estimated';

alter table public.usage_requests
  drop constraint if exists usage_requests_source_check;
alter table public.usage_requests
  add constraint usage_requests_source_check
  check (usage_source in ('provider_reported', 'estimated', 'unknown'));

-- 2. Trial grant para sa server ------------------------------------------
-- Kapareho ng claim_trial_credits(), pero tahasang p_user_id — kaya
-- service_role lang ang makakatawag at hindi ito umaasa sa auth.uid().
create or replace function public.grant_trial_for(p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_campaign public.trial_campaigns%rowtype;
  v_plan public.plan_versions%rowtype;
  v_grant uuid;
  v_lot uuid;
  v_expires timestamptz;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  if exists (select 1 from public.trial_grants where user_id = p_user_id) then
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
    p_user_id, v_campaign.id, v_plan.id, v_expires, 0
  ) returning id into v_grant;

  insert into public.credit_lots (user_id, trial_grant_id, granted, expires_at)
  values (p_user_id, v_grant, v_plan.credits, v_expires)
  returning id into v_lot;

  insert into public.credit_entries (lot_id, kind, units, idempotency_key, reason)
  values (v_lot, 'grant', v_plan.credits, 'trial-grant:' || p_user_id, 'trial');

  update public.trial_campaigns
  set slots_used = slots_used + 1
  where id = v_campaign.id;

  return jsonb_build_object(
    'ok', true, 'credits', v_plan.credits, 'lot_id', v_lot, 'expires_at', v_expires
  );
end $$;

-- 3. Settlement gamit ang totoong USD cost --------------------------------
-- Ang provider ang nagsasabi ng gastos (hal. usage.cost ng OpenRouter).
-- Isang credit = PHP 0.10 ng budgeted na gastos.
create or replace function public.settle_credits_usd(
  p_usage_id uuid,
  p_usd_micros bigint,
  p_input_tokens integer,
  p_output_tokens integer,
  p_calls integer default 1,
  p_provider_request_id text default null,
  p_source text default 'provider_reported'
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

-- 4. Kapag hindi tiyak ang usage -----------------------------------------
-- Hindi ibinabalik ang hold at hindi ito itinuturing na libre. Mananatiling
-- 'unknown' hanggang may mag-reconcile, at ang buong cap ang binibilang sa
-- budget para hindi makalusot ang gastos.
create or replace function public.mark_usage_unknown(
  p_usage_id uuid,
  p_reason text default 'usage_unavailable'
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

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'unknown',
      usage_source = 'unknown',
      actual_php_micros = v_usage.cap_php_micros,
      updated_at = now()
  where id = p_usage_id;

  insert into public.audit_events (actor, action, target, after_data)
  values (v_usage.user_id, 'usage_unknown', p_usage_id::text,
          jsonb_build_object('reason', left(coalesce(p_reason, 'unknown'), 120),
                             'cap_php_micros', v_usage.cap_php_micros));

  return jsonb_build_object('ok', true, 'status', 'unknown',
                            'pending_units', v_usage.reserved_units);
end $$;

-- 5. OpenRouter rate card -------------------------------------------------
-- PANSAMANTALA ang mga numero. Ang settlement ay gumagamit ng totoong
-- usage.cost mula sa OpenRouter, kaya ang rate na ito ay para lang sa laki
-- ng hold. Palitan pagkatapos i-verify sa invoice.
insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openrouter', 'deepseek/deepseek-v4.1-flash-1017', 1, 'text',
   0.026, 0.26, null, 8192, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;

-- 6. Access: money RPCs para sa server lang ------------------------------
revoke all on function public.reserve_credits(uuid, uuid, integer, integer, text)
  from public, anon, authenticated;
revoke all on function public.settle_credits(uuid, integer, integer, text)
  from public, anon, authenticated;
revoke all on function public.release_credits(uuid, text)
  from public, anon, authenticated;
revoke all on function public.reserve_image_credits(uuid, uuid, integer, text)
  from public, anon, authenticated;
revoke all on function public.reserve_hold(uuid, uuid, bigint, text, text)
  from public, anon, authenticated;
revoke all on function public.claim_trial_credits()
  from public, anon, authenticated;
revoke all on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text)
  from public, anon, authenticated;
revoke all on function public.mark_usage_unknown(uuid, text)
  from public, anon, authenticated;
revoke all on function public.grant_trial_for(uuid)
  from public, anon, authenticated;

grant execute on function public.reserve_credits(uuid, uuid, integer, integer, text) to service_role;
grant execute on function public.settle_credits(uuid, integer, integer, text) to service_role;
grant execute on function public.release_credits(uuid, text) to service_role;
grant execute on function public.reserve_image_credits(uuid, uuid, integer, text) to service_role;
grant execute on function public.reserve_hold(uuid, uuid, bigint, text, text) to service_role;
grant execute on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text) to service_role;
grant execute on function public.mark_usage_unknown(uuid, text) to service_role;
grant execute on function public.grant_trial_for(uuid) to service_role;
