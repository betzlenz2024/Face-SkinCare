-- ---------------------------------------------------------------------------
-- 0033 — Student AI: bagong plan versions at plan entitlements
--
-- Immutable ang plan_versions, kaya bagong version ang paraan ng pagbabago ng
-- presyo. Hindi ginalaw ang version 1: iyon ang binili ng mga existing na
-- subscriber, at iyon pa rin ang nakalagay sa mga confirmed order.
--
-- Ang limits ay nasa feature_flags. Ang code ang nagpapatupad; hindi ito
-- dekorasyon. Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Bagong versions -------------------------------------------------------
insert into public.plan_versions (plan_code, version, price_php_centavos, credits, ttl_days, feature_flags)
values
  ('trial', 2,     0,   30,  7, '{
     "max_chars": 2000, "max_input_tokens": 4096, "max_output_tokens": 512,
     "daily_chat_limit": 10, "images_per_period": 1,
     "image_quality": "standard", "models": ["basic"],
     "pdf": false, "report": false, "reasoning": false
   }'::jsonb),
  ('basic', 2,  4900,  150, 30, '{
     "max_chars": 4000, "max_input_tokens": 8192, "max_output_tokens": 1024,
     "daily_chat_limit": null, "images_per_period": null,
     "image_quality": "standard", "models": ["basic"],
     "pdf": false, "report": false, "reasoning": false
   }'::jsonb),
  ('plus',  2,  9900,  300, 30, '{
     "max_chars": 8000, "max_input_tokens": 16384, "max_output_tokens": 2048,
     "daily_chat_limit": null, "images_per_period": null,
     "image_quality": "standard", "models": ["basic", "advanced"],
     "pdf": true, "report": false, "reasoning": false
   }'::jsonb),
  ('pro',   2, 39900, 1200, 30, '{
     "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 8192,
     "daily_chat_limit": null, "images_per_period": null,
     "image_quality": "hd", "models": ["basic", "advanced", "reasoning"],
     "pdf": true, "report": true, "reasoning": true
   }'::jsonb)
on conflict (plan_code, version) do nothing;

-- 2. Flags ng pinakabagong version ----------------------------------------
-- Ang limits ay laging mula sa kasalukuyang version ng plan code. Ang
-- credits at presyo naman ay mula sa version na binili ng user, para hindi
-- mabago ang nabiling terms.
create or replace function public.plan_flags(p_plan_code text)
returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(
    (select pv.feature_flags
       from public.plan_versions pv
      where pv.plan_code = p_plan_code
      order by pv.version desc
      limit 1),
    '{}'::jsonb
  )
$$;

-- 3. Anong plan ang aktibo ngayon ----------------------------------------
create or replace function public.effective_plan(p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text;
  v_version uuid;
  v_credits integer;
  v_price integer;
  v_ends timestamptz;
  v_trial boolean := false;
begin
  select pv.plan_code, pv.id, pv.credits, pv.price_php_centavos, s.ends_at
    into v_code, v_version, v_credits, v_price, v_ends
    from public.subscriptions s
    join public.plan_versions pv on pv.id = s.plan_version_id
   where s.user_id = p_user_id and s.status = 'active' and s.ends_at > now()
   order by s.ends_at desc
   limit 1;

  if v_code is null then
    select pv.plan_code, pv.id, pv.credits, pv.price_php_centavos, t.expires_at
      into v_code, v_version, v_credits, v_price, v_ends
      from public.trial_grants t
      join public.plan_versions pv on pv.id = t.plan_version_id
     where t.user_id = p_user_id and t.expires_at > now()
     order by t.expires_at desc
     limit 1;
    v_trial := v_code is not null;
  end if;

  -- Walang aktibong plan: pinakamababang limit pa rin ang ipapatupad.
  if v_code is null then
    v_code := 'trial';
    v_trial := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'plan_code', v_code,
    'plan_version_id', v_version,
    'credits_total', coalesce(v_credits, 0),
    'price_php_centavos', coalesce(v_price, 0),
    'expires_at', v_ends,
    'is_trial', v_trial,
    'flags', public.plan_flags(v_code)
  );
end $$;

-- 4. Para sa UI: sariling plan lang --------------------------------------
create or replace function public.my_plan()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;
  return public.effective_plan(v_user);
end $$;

-- 5. Mga bilang para sa daily at trial caps ------------------------------
create or replace function public.chat_requests_today(p_user_id uuid)
returns integer
language sql stable set search_path = public, pg_temp as $$
  select count(*)::integer
    from public.usage_requests
   where user_id = p_user_id
     and kind = 'text'
     and created_at >= (date_trunc('day', now() at time zone 'Asia/Manila')
                        at time zone 'Asia/Manila')
$$;

create or replace function public.images_used(p_user_id uuid)
returns integer
language sql stable set search_path = public, pg_temp as $$
  select count(*)::integer
    from public.usage_requests
   where user_id = p_user_id
     and kind = 'image'
     and status in ('reserved', 'in_flight', 'settled')
$$;

-- 6. Isang billable request kada account ---------------------------------
insert into public.platform_settings (key, value) values
  ('max_concurrent_requests', '1'::jsonb)
on conflict (key) do update set value = '1'::jsonb;

-- 7. Grants --------------------------------------------------------------
revoke all on function public.effective_plan(uuid) from public, anon, authenticated;
revoke all on function public.chat_requests_today(uuid) from public, anon, authenticated;
revoke all on function public.images_used(uuid) from public, anon, authenticated;
revoke all on function public.my_plan() from public, anon;
grant execute on function public.effective_plan(uuid) to service_role;
grant execute on function public.chat_requests_today(uuid) to service_role;
grant execute on function public.images_used(uuid) to service_role;
grant execute on function public.my_plan() to authenticated, service_role;
grant execute on function public.plan_flags(text) to authenticated, service_role;
