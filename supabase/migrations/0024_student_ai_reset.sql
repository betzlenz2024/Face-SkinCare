-- ---------------------------------------------------------------------------
-- 0024 — Student AI: alisin ang skincare domain (0024)
--
-- Conversational AI + image generation na ang produkto. Wala nang face scan,
-- routine, skin report, ingredient media, o voucher. Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

drop table if exists public.ingredient_media cascade;
drop table if exists public.routine_logs cascade;
drop table if exists public.reports cascade;
drop table if exists public.scans cascade;
drop table if exists public.skin_scan_usage cascade;
drop table if exists public.scan_packs cascade;
drop table if exists public.voucher_codes cascade;

alter table public.profiles drop column if exists skin_type;
alter table public.profiles drop column if exists allergies;
alter table public.profiles drop column if exists concerns;

-- Naka-pin dati ang orders sa scan_packs; wala nang pack ngayon.
-- Sa bagong project, wala pang orders table — kaya sinusuri muna.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'pack_id'
  ) then
    alter table public.orders alter column pack_id drop not null;
  end if;
end $$;
