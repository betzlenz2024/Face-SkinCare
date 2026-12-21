-- ---------------------------------------------------------------------------
-- 0035 — Student AI: GoodDollar sa bagong schema
--
-- Nasa payment_orders, plan_versions, crypto_quotes at subscriptions na ang
-- order. Hindi na ginagamit ang gooddollar_payment_* (legacy). Nananatili ang
-- mga lumang table para sa historical records — hindi binubura.
--
-- NAKA-DISABLE. Wala pang secure na paraan para i-attribute ang isang
-- transfer sa isang order: kailangan ng natatanging deposit address kada
-- order, at wala tayong custody o address-generation service. Kapag shared
-- receiver + parehong halaga lang ang gagamitin, hindi malalaman kung kanino
-- ang bayad. Kaya hindi ito pinapagana at hindi ito ginagaya.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Settings -------------------------------------------------------------
insert into public.platform_settings (key, value) values
  ('gooddollar_enabled', 'false'::jsonb),
  ('gooddollar_receiver', '{
     "network": "celo",
     "chain_id": 42220,
     "token": "G$",
     "token_contract": "0x62B8B11039FcfE5aB0C56E743bC417D4a469483",
     "token_decimals": 18,
     "address": null
   }'::jsonb),
  ('gooddollar_php_per_token', 'null'::jsonb),
  ('gooddollar_deposit_address_source', 'null'::jsonb)
on conflict (key) do nothing;

-- 2. Order + quote --------------------------------------------------------
create or replace function public.create_gooddollar_order(p_plan_code text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_enabled boolean;
  v_plan public.plan_versions%rowtype;
  v_receiver jsonb;
  v_rate numeric;
  v_address text;
  v_amount_atomic numeric(78, 0);
  v_quote uuid;
  v_order uuid;
  v_expires timestamptz := now() + interval '10 minutes';
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select coalesce((value #>> '{}')::boolean, false) into v_enabled
  from public.platform_settings where key = 'gooddollar_enabled';

  if not coalesce(v_enabled, false) then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  select * into v_plan
  from public.plan_versions
  where plan_code = p_plan_code and plan_code <> 'trial'
  order by version desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_plan');
  end if;

  select value into v_receiver
  from public.platform_settings where key = 'gooddollar_receiver';

  select (value #>> '{}')::numeric into v_rate
  from public.platform_settings where key = 'gooddollar_php_per_token';

  select value #>> '{}' into v_address
  from public.platform_settings where key = 'gooddollar_deposit_address_source';

  -- Walang quote o walang natatanging address: huwag magkunwari.
  if v_rate is null or v_rate <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_quote_source');
  end if;
  if v_address is null or length(trim(v_address)) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_deposit_address');
  end if;

  -- PHP centavos -> token, atomic units
  v_amount_atomic := ceil(
    (v_plan.price_php_centavos / 100.0) / v_rate
    * power(10, coalesce((v_receiver ->> 'token_decimals')::integer, 18))
  )::numeric(78, 0);

  insert into public.crypto_quotes (
    chain_id, token_contract, token_decimals, deposit_address,
    amount_atomic, rate_snapshot, source, start_block, expires_at
  ) values (
    coalesce((v_receiver ->> 'chain_id')::integer, 42220),
    coalesce(v_receiver ->> 'token_contract', ''),
    coalesce((v_receiver ->> 'token_decimals')::integer, 18),
    v_address,
    v_amount_atomic,
    jsonb_build_object('php_per_token', v_rate, 'plan_code', v_plan.plan_code,
                       'plan_version', v_plan.version),
    'platform_setting',
    0,
    v_expires
  ) returning id into v_quote;

  insert into public.payment_orders (
    user_id, plan_version_id, method, status, amount_php_centavos,
    receiver_snapshot, quote_id, expires_at
  ) values (
    v_user, v_plan.id, 'gooddollar', 'awaiting_transfer', v_plan.price_php_centavos,
    v_receiver, v_quote, v_expires
  ) returning id into v_order;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order,
    'quote_id', v_quote,
    'plan_code', v_plan.plan_code,
    'price_php_centavos', v_plan.price_php_centavos,
    'credits', v_plan.credits,
    'receiver', v_receiver,
    'amount_atomic', v_amount_atomic::text,
    'expires_at', v_expires
  );
end $$;

revoke all on function public.create_gooddollar_order(text) from public, anon;
grant execute on function public.create_gooddollar_order(text) to authenticated, service_role;
