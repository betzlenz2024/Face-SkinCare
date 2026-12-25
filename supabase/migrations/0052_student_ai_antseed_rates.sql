-- ---------------------------------------------------------------------------
-- 0052 — Antseed: rate card
--
-- Isang OpenAI-compatible gateway ang Antseed, kaya pareho ang chat at image
-- na landas: reserve → provider call → settle. Ang rate row ang nagpapasya kung
-- magkano ang hold at ang singil; walang row, walang tawag.
--
-- Chat: DeepSeek V4.1 Flash — ang na-verify na $0.098 / $0.294 kada Mtok.
-- Image: GPT Image 2 — placeholder pa ang $0.04 kada larawan. I-verify sa
--        invoice ng Antseed at i-update sa bagong version kung iba.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('antseed', 'deepseek-v4.1-flash', 1, 'text', 0.098, 0.294, null, 8192, 60, 0.25, 100000),
  ('antseed', 'gpt-image-2', 1, 'image', 0, 0, 0.04, 1, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;
