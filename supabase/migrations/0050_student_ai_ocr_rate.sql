-- ---------------------------------------------------------------------------
-- 0050 — Bayad sa OCR
--
-- Libre ang pagbasa ng screenshot noong 0047: walang rate row, walang
-- reservation, kaya ₱0.10 kada larawan ang gastos na walang siningil. Dito
-- naka-register ang presyo ng bawat vision model, para dumaan sa parehong
-- reserve/settle na gaya ng chat.
--
-- `kind = 'text'` ang ginagamit: token ang binabayaran sa vision call, hindi
-- image generation, kaya hindi kailangang baguhin ang check constraint.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openrouter', 'google/gemini-2.5-flash', 1, 'text', 0.30, 2.50, null, 2048, 60, 0.25, 100000),
  ('openai', 'gpt-4o-mini', 2, 'text', 0.15, 0.60, null, 2048, 60, 0.25, 100000),
  ('groq', 'meta-llama/llama-4-scout-17b-16e-instruct', 1, 'text', 0.11, 0.34, null, 2048, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;
