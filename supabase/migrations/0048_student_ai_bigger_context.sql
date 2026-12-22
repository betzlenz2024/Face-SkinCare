-- ---------------------------------------------------------------------------
-- 0048 — Mas malaking input at output
--
-- Ang 32,768 input ay hindi kailanman nagamit: 24,000 ang provider budget, at
-- iyon ang nananaig. Itinaas ang dalawa para magamit talaga ang 64,000.
--
-- Ang output ay dating 4,096 sa Trial/Basic/Plus at 8,192 sa Pro. Pareho na
-- ngayong 8,192 — iyon ang na-verify na hangganan ng modelo at ng rate row
-- (`model_rates.max_output_tokens`), kaya hindi ito lumalampas sa sinusuportahan.
--
-- Ang `max_chars` ay hindi ginagalaw: 32,000 characters (~10,000 tokens) ang
-- mensahe ng user, sapat na para sa isang tanong.
--
-- Immutable ang plan_versions, kaya bagong version ang isinusulat. Idempotent:
-- kapag may version nang eksaktong ganoon, walang idinadagdag.
-- ---------------------------------------------------------------------------

with latest as (
  select pv.*
    from public.plan_versions pv
   where pv.version = (
     select max(version) from public.plan_versions x where x.plan_code = pv.plan_code
   )
),
next_versions as (
  select plan_code, coalesce(max(version), 0) + 1 as version
    from public.plan_versions
   group by plan_code
),
wanted as (
  select latest.*,
         latest.feature_flags
           || jsonb_build_object('max_input_tokens', 65536, 'max_output_tokens', 8192) as new_flags
    from latest
)
insert into public.plan_versions (
  plan_code, version, price_php_centavos, credits, ttl_days, feature_flags
)
select w.plan_code, nv.version, w.price_php_centavos, w.credits, w.ttl_days, w.new_flags
  from wanted w
  join next_versions nv on nv.plan_code = w.plan_code
 where w.feature_flags is distinct from w.new_flags
   and not exists (
     select 1 from public.plan_versions existing
      where existing.plan_code = w.plan_code
        and existing.price_php_centavos = w.price_php_centavos
        and existing.credits = w.credits
        and existing.ttl_days = w.ttl_days
        and existing.feature_flags = w.new_flags
   )
on conflict (plan_code, version) do nothing;
