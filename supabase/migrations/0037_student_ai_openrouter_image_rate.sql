-- ---------------------------------------------------------------------------
-- 0037 — Student AI: rate row para sa OpenRouter image model
--
-- Kapag OpenRouter lang ang key na naka-set (walang OpenAI), ito ang
-- gagamitin ng /api/images. Presyo kada larawan (~$0.039): 1290 image tokens
-- × $0.00003, gaya ng image_output sa OpenRouter pricing.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------
insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openrouter', 'google/gemini-2.5-flash-image', 1, 'image', 0, 0, 0.039, 1, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;
