-- ---------------------------------------------------------------------------
-- 0040 — Student AI: verified na rate card ng OpenRouter text model
--
-- Ni-verify sa https://openrouter.ai/api/v1/models noong 2026-12-12:
--   deepseek/deepseek-v4.1-flash-1017
--     input  $0.000000098 / token  = $0.098 per million
--     output $0.000000294 / token  = $0.294 per million
--     context 1,048,576 · max completion 393,216
--     supported: max_tokens, tools, tool_choice, temperature, reasoning
--
-- Ang version 1 (0034) ay $0.026/$0.26 — masyadong mababa sa input, kaya
-- maliit ang hold at magdudulot ng variance. Hindi ginalaw ang version 1:
-- bagong version lang ang idinagdag, at iyon ang pinakabagong binabasa.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openrouter', 'deepseek/deepseek-v4.1-flash-1017', 2, 'text',
   0.098, 0.294, null, 8192, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;
