-- ---------------------------------------------------------------------------
-- PREFLIGHT — read-only. Patakbuhin ito BAGO ang RUN_PENDING.sql.
--
-- Walang binabago sa public schema. Tolerante ito: kung na-drop na ang isang
-- table, "wala na" ang isasagot sa halip na mag-error.
--
-- Dynamic SQL (EXECUTE) ang gamit sa mga table na maaaring wala na — kapag
-- direktang isinulat ang `from public.scans`, binabagsak ng Postgres ang buong
-- statement kahit hindi pa nito pinapatakbo.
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

-- 3, 4, 7. Data na mawawala, bayad sa lumang orders, at storage -----------
drop table if exists pg_temp.preflight_rows;
create temp table preflight_rows (section text, label text, value text);

do $$
declare
  t text;
  n bigint;
  r record;
begin
  foreach t in array array[
    'scans', 'reports', 'routine_logs', 'skin_scan_usage',
    'scan_packs', 'voucher_codes', 'ingredient_media'
  ] loop
    if to_regclass('public.' || t) is null then
      insert into preflight_rows values ('3', t, 'wala na');
    else
      execute format('select count(*) from public.%I', t) into n;
      insert into preflight_rows values ('3', t, n || ' row(s)');
    end if;
  end loop;

  if to_regclass('public.orders') is null then
    insert into preflight_rows values ('4', 'orders', 'wala na ang table');
  else
    for r in execute
      'select status, count(*) as c, sum(price_php) as t from public.orders group by status'
    loop
      insert into preflight_rows
      values ('4', r.status, r.c || ' order(s), PHP ' || coalesce(r.t, 0));
    end loop;
  end if;

  if to_regclass('storage.buckets') is null then
    insert into preflight_rows values ('7', 'storage', 'walang storage schema');
  else
    for r in execute 'select id, public, file_size_limit from storage.buckets order by id' loop
      insert into preflight_rows
      values ('7', r.id, 'public=' || r.public || ', limit=' || coalesce(r.file_size_limit::text, '-'));
    end loop;
  end if;
end $$;

select section, label, value
from preflight_rows
order by section, label;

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

-- 6. Mga column ng profiles (may is_admin ba?) ---------------------------
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
order by ordinal_position;
