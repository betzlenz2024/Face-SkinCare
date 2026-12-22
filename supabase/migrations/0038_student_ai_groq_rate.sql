-- ---------------------------------------------------------------------------
-- 0038 — Student AI: rate row para sa Groq (openai/gpt-oss-120b)
--
-- Free tier ang Groq (10 RPM / 100 RPD / 200K tokens kada araw), pero may
-- bayad kapag lumampas. Ito ang published na presyo; ang free tier ay $0 sa
-- bulsa ng operator, kaya kumikita pa ang credits dito.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------
insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('groq', 'openai/gpt-oss-120b', 1, 'text', 0.33, 0.71, null, 65536, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;
