-- ---------------------------------------------------------------------------
-- 0046 — Student AI: file analysis sa lahat ng plan
--
-- Nasa `pdf` flag ang pahintulot sa kalakip na file. Noong 0041, Plus at Pro
-- lang ang may true. Ang estudyanteng libre ay may 30 credits — sapat iyon
-- para subukan ang isang screenshot ng homework, at iyon ang pinakamalaking
-- dahilan kung bakit siya mag-a-upgrade.
--
-- Walang binago sa presyo, credits o ttl_days: bagong version lang na may
-- `pdf: true`. Immutable ang lumang version dahil iyon ang binili ng mga
-- existing na subscriber.
--
-- Idempotent: kapag may version nang ganoon, walang idinadagdag.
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
)
insert into public.plan_versions (
  plan_code, version, price_php_centavos, credits, ttl_days, feature_flags
)
select latest.plan_code,
       nv.version,
       latest.price_php_centavos,
       latest.credits,
       latest.ttl_days,
       latest.feature_flags || '{"pdf": true}'::jsonb
  from latest
  join next_versions nv on nv.plan_code = latest.plan_code
 where latest.feature_flags->>'pdf' is distinct from 'true'
   and not exists (
     select 1 from public.plan_versions existing
      where existing.plan_code = latest.plan_code
        and existing.price_php_centavos = latest.price_php_centavos
        and existing.credits = latest.credits
        and existing.ttl_days = latest.ttl_days
        and existing.feature_flags = latest.feature_flags || '{"pdf": true}'::jsonb
   )
on conflict (plan_code, version) do nothing;
