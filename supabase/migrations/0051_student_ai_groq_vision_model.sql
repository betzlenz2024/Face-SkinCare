-- ---------------------------------------------------------------------------
-- 0051 — Tamang vision model para sa Groq
--
-- Ang 0050 ay nag-rate sa `meta-llama/llama-4-scout-17b-16e-instruct`. Text
-- model pa rin iyon sa Groq, pero hindi na tumatanggap ng larawan — kaya lahat
-- ng screenshot ay 400 at "hindi mabasa" ang sinasabi sa estudyante.
--
-- Ang nakalista sa Groq vision docs ngayon: `qwen/qwen3.8-27b`
-- (20 MB, 3 larawan kada request, 2,048 tokens kada larawan).
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('groq', 'qwen/qwen3.8-27b', 1, 'text', 0.80, 4.00, null, 16384, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;
