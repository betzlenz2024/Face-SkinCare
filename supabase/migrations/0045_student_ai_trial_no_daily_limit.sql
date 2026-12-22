-- ---------------------------------------------------------------------------
-- 0045 — Trial: walang daily cap
--
-- Ang 10 kada araw ay humaharang sa user na gustong gamitin lahat ng 30
-- libreng credits sa isang araw. Ang credits na mismo ang hangganan, kaya
-- hindi kailangan ng pangalawang limitasyon.
--
-- Ang plan_versions ay immutable, kaya bagong version ang isinusulat, at
-- hindi ginagalaw ang mga dating version na binili ng subscribers.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

insert into public.plan_versions (
  plan_code, version, price_php_centavos, credits, ttl_days, feature_flags
)
select
  pv.plan_code,
  pv.version + 1,
  pv.price_php_centavos,
  pv.credits,
  pv.ttl_days,
  pv.feature_flags - 'daily_chat_limit'
from public.plan_versions pv
where pv.plan_code = 'trial'
  and pv.version = (
    select max(version) from public.plan_versions where plan_code = 'trial'
  )
on conflict (plan_code, version) do nothing;
