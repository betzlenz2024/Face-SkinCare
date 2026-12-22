-- ---------------------------------------------------------------------------
-- 0041 — Student AI: pareho ang kakayahan ng lahat ng plan
--
-- Bakit: ang credits ang tunay na hangganan ng gastos. Ang bawat request ay
-- nagre-reserve muna ng credits bago tawagin ang provider, at bumabalik ang
-- sobra. Kaya hindi na kailangang putulin ang sagot ng trial sa 512 tokens
-- para mapigilan ang gastos — 30 credits pa rin ang maximum na magagastos ng
-- isang trial account, gaano man kahaba ang isang sagot.
--
-- Bagong allowance (version 3, pareho sa trial, basic at plus):
--   max_chars        32,000   (~8,000 tokens ng input)
--   max_input_tokens 32,768
--   max_output_tokens 4,096   (~3,000 salita — kasya ang isang buong report)
--   report           true     (headings, lists at tables)
--
-- Hindi binago: presyo, credits at ttl_days — ang binili ng user ay ganoon
-- pa rin. Pro lang ang may 8,192 output at reasoning, dahil ang mahabang
-- reasoning ay kumakain ng output budget at ng 60s na route limit.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

with next_versions as (
  select plan_code, coalesce(max(version), 0) + 1 as version
    from public.plan_versions
   group by plan_code
)
insert into public.plan_versions (
  plan_code, version, price_php_centavos, credits, ttl_days, feature_flags
)
select v.plan_code, nv.version, v.price_php_centavos, v.credits, v.ttl_days, v.feature_flags
  from (values
    ('trial',     0,   30,  7, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 4096,
       "daily_chat_limit": 10, "images_per_period": 1,
       "image_quality": "standard", "models": ["basic"],
       "pdf": false, "report": true, "reasoning": false
     }'::jsonb),
    ('basic',  4900,  150, 30, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 4096,
       "daily_chat_limit": null, "images_per_period": null,
       "image_quality": "standard", "models": ["basic"],
       "pdf": false, "report": true, "reasoning": false
     }'::jsonb),
    ('plus',   9900,  300, 30, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 4096,
       "daily_chat_limit": null, "images_per_period": null,
       "image_quality": "standard", "models": ["basic", "advanced"],
       "pdf": true, "report": true, "reasoning": false
     }'::jsonb),
    ('pro',   39900, 1200, 30, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 8192,
       "daily_chat_limit": null, "images_per_period": null,
       "image_quality": "hd", "models": ["basic", "advanced", "reasoning"],
       "pdf": true, "report": true, "reasoning": true
     }'::jsonb)
  ) as v(plan_code, price_php_centavos, credits, ttl_days, feature_flags)
  join next_versions nv on nv.plan_code = v.plan_code
 -- Kung may version nang eksaktong ganoon, huwag nang magdagdag. Kung wala
 -- ito, bawat run ay nagdadagdag ng version at pumapalo sa 4, 5, 6, 7...
 where not exists (
   select 1 from public.plan_versions existing
    where existing.plan_code = v.plan_code
      and existing.price_php_centavos = v.price_php_centavos
      and existing.credits = v.credits
      and existing.ttl_days = v.ttl_days
      and existing.feature_flags = v.feature_flags
 )
on conflict (plan_code, version) do nothing;
