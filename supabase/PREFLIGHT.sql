-- ---------------------------------------------------------------------------
-- PREFLIGHT — read-only. Patakbuhin ito BAGO ang RUN_PENDING.sql.
--
-- Walang binabago kahit ano. Sinasagot lang nito ang apat na tanong:
--   1. Nasaang migration na ba ako?
--   2. May data bang mawawala?
--   3. Kumpleto ba ang mga function na aasaahan ng 0024-0031?
--   4. May bucket ba para sa receipts at images?
-- ---------------------------------------------------------------------------

-- 1. Mga table na nasa public ngayon ---------------------------------------
select table_name
from information_schema.tables
where table_schema = 'public' and table_type = 'BASE TABLE'
order by table_name;

-- 2. Applied na ba ang Student AI? (false = hindi pa) ----------------------
select
  to_regclass('public.payment_orders') is not null as may_payment_orders,
  to_regclass('public.credit_lots')    is not null as may_credit_lots,
  to_regclass('public.plan_versions')  is not null as may_plan_versions,
  to_regclass('public.scans')          is not null as may_scans_luma;

-- 3. Ilan ang mawawala kapag tumakbo ang 0024 ------------------------------
select 'scans' as table_name, count(*) as rows from public.scans
union all select 'reports', count(*) from public.reports
union all select 'routine_logs', count(*) from public.routine_logs
union all select 'skin_scan_usage', count(*) from public.skin_scan_usage
union all select 'scan_packs', count(*) from public.scan_packs
union all select 'voucher_codes', count(*) from public.voucher_codes
union all select 'ingredient_media', count(*) from public.ingredient_media
order by table_name;

-- 4. May totoong bayad ba sa lumang orders? I-export ito kung meron --------
select status, count(*) as orders, sum(price_php) as php_total
from public.orders
group by status
order by status;

-- 5. Mga function na kailangan ng bagong migration ------------------------
select p.proname, p.pronargs
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'is_admin', 'handle_new_user', 'claim_web_search', 'claim_welcome_credits',
    'cost_php_micros', 'credits_for_php', 'lot_available'
  )
order by p.proname;

-- 6. Mga column ng profiles (may skin_type pa ba?) ------------------------
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;

-- 7. Storage buckets ------------------------------------------------------
select id, public, file_size_limit
from storage.buckets
order by id;
