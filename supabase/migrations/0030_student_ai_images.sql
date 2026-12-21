-- ---------------------------------------------------------------------------
-- 0030 — Student AI: image generation sa parehong reservation
--
-- Ang larawan ay may takdang halaga kada piraso, kaya iba ang kuwenta kaysa
-- text (tokens). Isang hold pa rin, isang settle, isang release.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Kind ----------------------------------------------------------------
alter table public.model_rates
  add column if not exists kind text not null default 'text';

alter table public.model_rates
  drop constraint if exists model_rates_kind_check;
alter table public.model_rates
  add constraint model_rates_kind_check check (kind in ('text', 'image'));

alter table public.usage_requests
  add column if not exists kind text not null default 'text';

alter table public.usage_requests
  drop constraint if exists usage_requests_kind_check;
alter table public.usage_requests
  add constraint usage_requests_kind_check check (kind in ('text', 'image'));

-- Ang halaga kada larawan ay placeholder — i-verify sa invoice.
insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openai', 'gpt-image-1', 1, 'image', 0, 0, 0.04, 1, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;

-- 2. Isang hold na pinagsasaluhan ng text at image ------------------------
create or replace function public.reserve_hold(
  p_user_id uuid,
  p_rate_id uuid,
  p_cap_php_micros bigint,
  p_kind text,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_caller uuid := auth.uid();
  v_rate public.model_rates%rowtype;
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
    raise exception 'reserve_hold: user mismatch' using errcode = '42501';
  end if;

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

  v_credits := public.credits_for_php(p_cap_php_micros, v_rate.php_per_credit_micros);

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

  if v_committed + p_cap_php_micros > v_limit then
    return jsonb_build_object('ok', false, 'reason', 'budget_exhausted');
  end if;

  insert into public.usage_requests (
    user_id, model_rate_id, lot_id, kind, status,
    reserved_units, cap_php_micros, idempotency_key
  ) values (
    p_user_id, p_rate_id, v_lot, p_kind, 'reserved',
    v_credits, p_cap_php_micros, p_idempotency_key
  ) returning * into v_usage;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_lot, 'hold', -v_credits, v_usage.id, 'hold:' || v_usage.id, 'reserve:' || p_kind);

  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'reserve', p_cap_php_micros, v_usage.id);

  return jsonb_build_object(
    'ok', true, 'replay', false, 'usage_id', v_usage.id, 'status', v_usage.status,
    'reserved_units', v_credits, 'cap_php_micros', p_cap_php_micros, 'lot_id', v_lot
  );
end $$;

-- 3. Text at image na wrappers ------------------------------------------
create or replace function public.reserve_credits(
  p_user_id uuid,
  p_rate_id uuid,
  p_input_tokens integer,
  p_max_output_tokens integer,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cap bigint;
begin
  if not exists (select 1 from public.model_rates where id = p_rate_id) then
    return jsonb_build_object('ok', false, 'reason', 'unknown_rate');
  end if;

  if p_input_tokens < 0 or p_max_output_tokens <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  v_cap := public.cost_php_micros(p_rate_id, p_input_tokens, p_max_output_tokens);

  return public.reserve_hold(p_user_id, p_rate_id, v_cap, 'text', p_idempotency_key);
end $$;

create or replace function public.reserve_image_credits(
  p_user_id uuid,
  p_rate_id uuid,
  p_images integer,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rate public.model_rates%rowtype;
  v_cap bigint;
begin
  select * into v_rate from public.model_rates where id = p_rate_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_rate');
  end if;

  if v_rate.image_usd_max is null then
    return jsonb_build_object('ok', false, 'reason', 'no_image_rate');
  end if;

  if p_images < 1 or p_images > 4 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  v_cap := ceil(
    v_rate.image_usd_max * v_rate.usd_to_php * 1000000 * (1 + v_rate.buffer_ratio)
  )::bigint * p_images;

  return public.reserve_hold(p_user_id, p_rate_id, v_cap, 'image', p_idempotency_key);
end $$;

-- 4. Settle: ang larawan ay may takdang halaga ---------------------------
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

  if v_usage.kind = 'image' then
    -- Takda ang halaga kada larawan; walang token count na babasahin.
    v_actual_cap := v_usage.cap_php_micros;
  else
    v_actual_cap := public.cost_php_micros(
      v_usage.model_rate_id,
      greatest(p_actual_input_tokens, 0),
      greatest(p_actual_output_tokens, 0)
    );
  end if;

  v_actual_credits := public.credits_for_php(v_actual_cap, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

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

-- 5. Storage para sa mga nalikhang larawan -------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang bucket ng 0030.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('generated-images', 'generated-images', false, 8000000, array['image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do update
    set public = false,
        file_size_limit = 8000000,
        allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

  execute $sql$drop policy if exists "generated_images_read_own" on storage.objects$sql$;
  execute $sql$
    create policy "generated_images_read_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'generated-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;
end;
$$;

-- 6. Access --------------------------------------------------------------
revoke all on function public.reserve_hold(uuid, uuid, bigint, text, text) from public, anon, authenticated;
revoke all on function public.reserve_image_credits(uuid, uuid, integer, text) from public, anon;

grant execute on function public.reserve_image_credits(uuid, uuid, integer, text) to authenticated, service_role;
