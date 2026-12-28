-- ============================================================================
--  RUN_ALL.sql — para sa BAGONG Supabase project
-- ============================================================================
--
--  Ito ang LAHAT ng migration, 0001 hanggang 0054, sa tamang
--  pagkakasunod-sunod. Isang paste lang.
--
--  PAANO GAMITIN
--    1. Bagong Supabase project
--    2. SQL Editor -> New query
--    3. I-paste ang BUONG file na ito
--    4. Run
--
--  HUWAG gamitin ito sa existing project na may data. Doon, PREFLIGHT.sql
--  muna, tapos RUN_PENDING.sql.
--
--  Bakit kasama ang luma: ang 0001-0023 ang nagtatag ng profiles, chat,
--  push, search, at ng payment-proofs bucket na ginagamit pa rin. Ang 0024
--  ang nagtatanggal ng skincare. Kaya tama pa rin ang dulo.
--
--  Ligtas ulitin. Idempotent lahat.
-- ============================================================================

-- ==========================================================================
-- 0001_init.sql
-- ==========================================================================

-- SkinSight AI — initial schema
-- Run this in the Supabase SQL editor (or via the Supabase CLI) on a fresh project.

-- ---------------------------------------------------------------------------
-- Helper: keep updated_at fresh
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles (one row per auth user)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  full_name text not null default '',
  age_confirmed boolean not null default false,
  skin_type text,
  concerns text[],
  allergies text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- Auto-create a profile from signup metadata (username, full_name, age_confirmed)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username, full_name, age_confirmed)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce((new.raw_user_meta_data ->> 'age_confirmed')::boolean, false)
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Username availability check (safe for anonymous signup form)
create or replace function public.is_username_available(uname text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles where lower(username) = lower(uname)
  );
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- scans
-- ---------------------------------------------------------------------------
create table if not exists public.scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'completed',
  image_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists scans_user_created_idx
  on public.scans (user_id, created_at desc);

alter table public.scans enable row level security;

drop policy if exists "scans_select_own" on public.scans;
create policy "scans_select_own" on public.scans
  for select using (auth.uid() = user_id);

drop policy if exists "scans_insert_own" on public.scans;
create policy "scans_insert_own" on public.scans
  for insert with check (auth.uid() = user_id);

drop policy if exists "scans_delete_own" on public.scans;
create policy "scans_delete_own" on public.scans
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- reports (AI analysis output, one per scan)
-- ---------------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  summary text,
  data jsonb not null,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists reports_user_created_idx
  on public.reports (user_id, created_at desc);

alter table public.reports enable row level security;

drop policy if exists "reports_select_own" on public.reports;
create policy "reports_select_own" on public.reports
  for select using (auth.uid() = user_id);

drop policy if exists "reports_insert_own" on public.reports;
create policy "reports_insert_own" on public.reports
  for insert with check (auth.uid() = user_id);

drop policy if exists "reports_delete_own" on public.reports;
create policy "reports_delete_own" on public.reports
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- chat_messages (AI skincare assistant history)
-- ---------------------------------------------------------------------------
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_user_created_idx
  on public.chat_messages (user_id, created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "chat_select_own" on public.chat_messages;
create policy "chat_select_own" on public.chat_messages
  for select using (auth.uid() = user_id);

drop policy if exists "chat_insert_own" on public.chat_messages;
create policy "chat_insert_own" on public.chat_messages
  for insert with check (auth.uid() = user_id);

drop policy if exists "chat_delete_own" on public.chat_messages;
create policy "chat_delete_own" on public.chat_messages
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Optional: private storage bucket for scan images (only if you enable storage)
-- Images are NOT persisted by the MVP by default for privacy; uncomment to use.
-- ---------------------------------------------------------------------------
-- insert into storage.buckets (id, name, public)
-- values ('scan-images', 'scan-images', false)
-- on conflict (id) do nothing;
--
-- drop policy if exists "scan_images_select_own" on storage.objects;
-- create policy "scan_images_select_own" on storage.objects
--   for select using (
--     bucket_id = 'scan-images'
--     and (storage.foldername(name))[1] = auth.uid()::text
--   );
--
-- drop policy if exists "scan_images_insert_own" on storage.objects;
-- create policy "scan_images_insert_own" on storage.objects
--   for insert with check (
--     bucket_id = 'scan-images'
--     and (storage.foldername(name))[1] = auth.uid()::text
--   );

-- ==========================================================================
-- 0002_authenticated_table_grants.sql
-- ==========================================================================

-- Row-level security policies do not grant SQL table privileges by themselves.
-- These grants enable only the operations used by the app; the existing RLS
-- policies continue to restrict each operation to the signed-in user's rows.

grant select, update on table public.profiles to authenticated;

grant select, insert, delete on table public.scans to authenticated;

grant select, insert, delete on table public.reports to authenticated;

grant insert, delete on table public.chat_messages to authenticated;

-- ==========================================================================
-- 0003_scan_rate_limit.sql
-- ==========================================================================

-- Atomic per-user scan quota: at most 3 analysis requests per rolling 24 hours.
-- The private usage table is only writable through the security-definer RPC.
create table if not exists public.skin_scan_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  requested_at timestamptz not null default now()
);

create index if not exists skin_scan_usage_user_time_idx
  on public.skin_scan_usage (user_id, requested_at desc);

alter table public.skin_scan_usage enable row level security;
revoke all on table public.skin_scan_usage from anon, authenticated;

drop function if exists public.claim_skin_scan();
create function public.claim_skin_scan()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  recent_count integer;
begin
  if current_user_id is null then
    return false;
  end if;

  -- Serialize claims per user; the inserted row is visible to the next caller.
  perform pg_advisory_xact_lock(hashtextextended(current_user_id::text, 0));

  delete from public.skin_scan_usage
  where user_id = current_user_id
    and requested_at <= now() - interval '30 days';

  select count(*) into recent_count
  from public.skin_scan_usage
  where user_id = current_user_id
    and requested_at > now() - interval '24 hours';

  if recent_count >= 3 then
    return false;
  end if;

  insert into public.skin_scan_usage (user_id) values (current_user_id);
  return true;
end;
$$;

revoke all on function public.claim_skin_scan() from public, anon;
grant execute on function public.claim_skin_scan() to authenticated;

-- ==========================================================================
-- 0004_routine_logs.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- routine_logs (araw-araw na check-in ng mga hakbang sa rutin)
--
-- Isang row kada hakbang kada araw. Ang "tapos na" ay kinakatawan ng
-- pagkakaroon ng row, kaya insert/delete lang ang kailangan — walang update.
-- ---------------------------------------------------------------------------
create table if not exists public.routine_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  period text not null check (period in ('morning', 'evening')),
  step_key text not null,
  completed_at timestamptz not null default now(),
  unique (user_id, log_date, step_key)
);

create index if not exists routine_logs_user_date_idx
  on public.routine_logs (user_id, log_date desc);

alter table public.routine_logs enable row level security;

drop policy if exists "routine_logs_select_own" on public.routine_logs;
create policy "routine_logs_select_own" on public.routine_logs
  for select using (auth.uid() = user_id);

drop policy if exists "routine_logs_insert_own" on public.routine_logs;
create policy "routine_logs_insert_own" on public.routine_logs
  for insert with check (auth.uid() = user_id);

drop policy if exists "routine_logs_delete_own" on public.routine_logs;
create policy "routine_logs_delete_own" on public.routine_logs
  for delete using (auth.uid() = user_id);

grant select, insert, delete on table public.routine_logs to authenticated;

-- ==========================================================================
-- 0005_push_subscriptions.sql
-- ==========================================================================

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  language text not null default 'fil' check (language in ('en', 'fil')),
  morning_reminder boolean not null default true,
  evening_reminder boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Push subscriptions are readable by owner" on public.push_subscriptions;
create policy "Push subscriptions are readable by owner"
  on public.push_subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Push subscriptions are insertable by owner" on public.push_subscriptions;
create policy "Push subscriptions are insertable by owner"
  on public.push_subscriptions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Push subscriptions are updatable by owner" on public.push_subscriptions;
create policy "Push subscriptions are updatable by owner"
  on public.push_subscriptions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Push subscriptions are deletable by owner" on public.push_subscriptions;
create policy "Push subscriptions are deletable by owner"
  on public.push_subscriptions for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on table public.push_subscriptions to authenticated;

-- ==========================================================================
-- 0006_push_reminder_dedupe.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Dedupe ng push reminder (0006)
--
-- Kung tumagal ang cron sa 60s limit, nagre-retry ang Vercel — at dahil
-- sunod-sunod ang send sa loop, kayang tumakbo ang dalawang instance nang
-- sabay. Walang paraan para malaman ng pangalawa na nagsend na ang una,
-- kaya doble ang notification sa bawat subscriber.
--
-- At-most-once ang pinili: mas mabuti ang makaligtaan ang isang paalala kaysa
-- makapag-spam. Minarkahan bago ipadala, hindi pagkatapos.
-- ---------------------------------------------------------------------------
alter table public.push_subscriptions
  add column if not exists last_sent_date date,
  add column if not exists last_sent_period text
    check (last_sent_period in ('morning', 'evening'));

comment on column public.push_subscriptions.last_sent_date is
  'Ang araw kung kailan huling naipadala ang paalala — ginagamit para hindi maulit.';

-- ==========================================================================
-- 0007_service_role_grants.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Grants para sa service_role (0007)
--
-- Ang service_role ay lumalampas sa RLS, pero HINDI nito nilalampasan ang
-- table privileges. Wala pang grant sa service_role sa 0001-0006 — lahat
-- nakalaan sa authenticated — kaya "permission denied for table
-- push_subscriptions" ang cron at walang paalalang nakakalabas.
--
-- Ito lang ang kailangan ng background job; walang insert dahil ang
-- subscription ay galing sa browser (authenticated + RLS).
-- ---------------------------------------------------------------------------
grant select, update, delete on table public.push_subscriptions to service_role;

grant select on table public.routine_logs to service_role;

-- ==========================================================================
-- 0008_credits_and_orders.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Scan credits, packs, GCash orders, at vouchers (0008)
--
-- Isang credit = isang scan. Ang presyo at bilang ng credit ay nasa
-- scan_packs, at kinokopya sa order ng trigger — hindi galing sa browser.
-- Kaya hindi kayang dayain ang ₱50 → 500 credit.
-- ---------------------------------------------------------------------------

-- 1. Balanse at admin flag ---------------------------------------------------
alter table public.profiles
  add column if not exists scan_credits integer not null default 0
    check (scan_credits >= 0),
  add column if not exists is_admin boolean not null default false;

-- 2. Packs ------------------------------------------------------------------
create table if not exists public.scan_packs (
  id text primary key,
  label text not null,
  price_php integer not null check (price_php > 0),
  credits integer not null check (credits > 0),
  active boolean not null default true,
  sort_order integer not null default 0
);

insert into public.scan_packs (id, label, price_php, credits, sort_order) values
  ('p50',  '10 scan', 50,  10, 1),
  ('p100', '23 scan', 100, 23, 2),
  ('p200', '50 scan', 200, 50, 3)
on conflict (id) do update
  set label = excluded.label,
      price_php = excluded.price_php,
      credits = excluded.credits,
      sort_order = excluded.sort_order;

-- 3. Orders -----------------------------------------------------------------
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  pack_id text not null references public.scan_packs (id),
  price_php integer not null,
  credits integer not null,
  gcash_ref text not null,
  proof_path text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined')),
  decline_reason text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null
);

create index if not exists orders_status_created_idx
  on public.orders (status, created_at desc);

create index if not exists orders_user_created_idx
  on public.orders (user_id, created_at desc);

-- Isang reference number, isang order — maliban kung tinanggihan.
create unique index if not exists orders_gcash_ref_unique_idx
  on public.orders (gcash_ref)
  where status <> 'declined';

-- 4. Ledger -----------------------------------------------------------------
create table if not exists public.credit_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  delta integer not null check (delta <> 0),
  reason text not null,
  order_id bigint references public.orders (id) on delete set null,
  voucher_code text,
  balance_after integer not null,
  created_at timestamptz not null default now()
);

create index if not exists credit_ledger_user_created_idx
  on public.credit_ledger (user_id, created_at desc);

-- 5. Vouchers ---------------------------------------------------------------
create table if not exists public.voucher_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  credits integer not null check (credits > 0),
  batch_id uuid not null,
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists voucher_codes_batch_idx
  on public.voucher_codes (batch_id);

-- 6. Helper: admin ba ang tumatawag? ----------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- 7. Order: kopyahin ang presyo/credit mula sa pack -------------------------
create or replace function public.orders_fill_pack()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p record;
  pending_count integer;
begin
  select * into p from public.scan_packs where id = new.pack_id and active;
  if not found then
    raise exception 'invalid_pack' using errcode = '22023';
  end if;

  select count(*) into pending_count
  from public.orders
  where user_id = new.user_id and status = 'pending';
  if pending_count >= 3 then
    raise exception 'too_many_pending' using errcode = '22023';
  end if;

  new.price_php := p.price_php;
  new.credits := p.credits;
  new.status := 'pending';
  new.decline_reason := null;
  new.reviewed_at := null;
  new.reviewed_by := null;
  return new;
end;
$$;

drop trigger if exists orders_fill_pack on public.orders;
create trigger orders_fill_pack
  before insert on public.orders
  for each row execute function public.orders_fill_pack();

-- 8. Bawas ng credit sa scan -------------------------------------------------
drop function if exists public.claim_skin_scan();

create function public.claim_skin_scan()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  balance integer;
  recent integer;
  daily_cap constant integer := 10;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  -- Serialize per user para hindi makalampas ang dalawang sabay na tawag.
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));

  select scan_credits into balance from public.profiles where id = uid;
  if balance is null then
    return jsonb_build_object('ok', false, 'reason', 'no_profile');
  end if;

  select count(*) into recent
  from public.skin_scan_usage
  where user_id = uid and requested_at > now() - interval '24 hours';

  if recent >= daily_cap then
    return jsonb_build_object('ok', false, 'reason', 'daily_limit', 'balance', balance);
  end if;

  if balance < 1 then
    return jsonb_build_object('ok', false, 'reason', 'no_credits', 'balance', 0);
  end if;

  update public.profiles set scan_credits = scan_credits - 1 where id = uid;
  insert into public.skin_scan_usage (user_id) values (uid);
  insert into public.credit_ledger (user_id, delta, reason, balance_after)
    values (uid, -1, 'scan', balance - 1);

  return jsonb_build_object('ok', true, 'balance', balance - 1);
end;
$$;

revoke all on function public.claim_skin_scan() from public, anon;
grant execute on function public.claim_skin_scan() to authenticated;

-- 9. Approve / decline (admin) ----------------------------------------------
create or replace function public.approve_order(p_order_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  admin_id uuid := auth.uid();
  o record;
  new_balance integer;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  update public.orders
    set status = 'approved', reviewed_at = now(), reviewed_by = admin_id
    where id = p_order_id and status = 'pending'
    returning * into o;

  if o.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;

  update public.profiles
    set scan_credits = scan_credits + o.credits
    where id = o.user_id
    returning scan_credits into new_balance;

  insert into public.credit_ledger (user_id, delta, reason, order_id, balance_after)
    values (o.user_id, o.credits, 'order #' || o.id || ' (' || o.pack_id || ')', o.id, new_balance);

  return jsonb_build_object('ok', true, 'credits', o.credits, 'balance', new_balance);
end;
$$;

create or replace function public.decline_order(p_order_id bigint, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  admin_id uuid := auth.uid();
  o record;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  update public.orders
    set status = 'declined',
        decline_reason = coalesce(nullif(trim(p_reason), ''), 'Hindi tinukoy'),
        reviewed_at = now(),
        reviewed_by = admin_id
    where id = p_order_id and status = 'pending'
    returning * into o;

  if o.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_pending');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.approve_order(bigint) from public, anon;
revoke all on function public.decline_order(bigint, text) from public, anon;
grant execute on function public.approve_order(bigint) to authenticated;
grant execute on function public.decline_order(bigint, text) to authenticated;

-- 10. Vouchers ---------------------------------------------------------------
create or replace function public.generate_voucher_code()
returns text
language sql
volatile
as $$
  select 'SKIN-'
    || substr(h, 1, 4) || '-'
    || substr(h, 5, 4) || '-'
    || substr(h, 9, 4)
  from (select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)) as h) s;
$$;

create or replace function public.create_voucher_batch(p_count integer, p_credits integer)
returns table (out_code text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  batch uuid := gen_random_uuid();
  i integer;
  candidate text;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_count is null or p_count < 1 or p_count > 500 then
    raise exception 'invalid_count' using errcode = '22023';
  end if;
  if p_credits is null or p_credits < 1 then
    raise exception 'invalid_credits' using errcode = '22023';
  end if;

  for i in 1..p_count loop
    loop
      candidate := public.generate_voucher_code();
      exit when not exists (select 1 from public.voucher_codes v where v.code = candidate);
    end loop;
    insert into public.voucher_codes (code, credits, batch_id)
      values (candidate, p_credits, batch);
    out_code := candidate;
    return next;
  end loop;
end;
$$;

create or replace function public.redeem_voucher(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  normalized text := upper(trim(coalesce(p_code, '')));
  v record;
  new_balance integer;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  -- Atomic claim: isa lang ang makakakuha ng row.
  update public.voucher_codes
    set used_by = uid, used_at = now()
    where code = normalized and used_at is null
    returning * into v;

  if v.id is null then
    if exists (select 1 from public.voucher_codes where code = normalized) then
      return jsonb_build_object('ok', false, 'reason', 'already_used');
    end if;
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  update public.profiles
    set scan_credits = scan_credits + v.credits
    where id = uid
    returning scan_credits into new_balance;

  insert into public.credit_ledger (user_id, delta, reason, voucher_code, balance_after)
    values (uid, v.credits, 'voucher', v.code, new_balance);

  return jsonb_build_object('ok', true, 'credits', v.credits, 'balance', new_balance);
end;
$$;

revoke all on function public.redeem_voucher(text) from public, anon;
revoke all on function public.create_voucher_batch(integer, integer) from public, anon;
grant execute on function public.redeem_voucher(text) to authenticated;
grant execute on function public.create_voucher_batch(integer, integer) to authenticated;

-- 11. Trial credits ----------------------------------------------------------
create or replace function public.grant_trial_credits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.scan_credits = 0 then
    update public.profiles set scan_credits = 5 where id = new.id;
    insert into public.credit_ledger (user_id, delta, reason, balance_after)
      values (new.id, 5, 'trial', 5);
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_grant_trial on public.profiles;
create trigger profiles_grant_trial
  after insert on public.profiles
  for each row execute function public.grant_trial_credits();

-- Bigyan din ang mga existing na user na wala pang ledger entry.
insert into public.credit_ledger (user_id, delta, reason, balance_after)
select p.id, 5, 'trial', 5
from public.profiles p
where p.scan_credits = 0
  and not exists (select 1 from public.credit_ledger l where l.user_id = p.id);

update public.profiles p
set scan_credits = 5
where p.scan_credits = 0
  and exists (select 1 from public.credit_ledger l where l.user_id = p.id and l.reason = 'trial');

-- 12. RLS --------------------------------------------------------------------
alter table public.scan_packs enable row level security;
alter table public.orders enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.voucher_codes enable row level security;

drop policy if exists "scan_packs_read" on public.scan_packs;
create policy "scan_packs_read" on public.scan_packs
  for select to authenticated using (active);

drop policy if exists "orders_select_own_or_admin" on public.orders;
create policy "orders_select_own_or_admin" on public.orders
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "orders_insert_own" on public.orders;
create policy "orders_insert_own" on public.orders
  for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "credit_ledger_select_own_or_admin" on public.credit_ledger;
create policy "credit_ledger_select_own_or_admin" on public.credit_ledger
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- Kailangan ng admin na makita ang username ng nag-order.
drop policy if exists "profiles_admin_read" on public.profiles;
create policy "profiles_admin_read" on public.profiles
  for select to authenticated using (public.is_admin());

drop policy if exists "voucher_codes_admin_read" on public.voucher_codes;
create policy "voucher_codes_admin_read" on public.voucher_codes
  for select to authenticated using (public.is_admin());

-- KRITIKAL: ang policy na "profiles_update_own" ay nagpapahintulot sa user na
-- i-update ang SARILING row — kasama sana ang scan_credits at is_admin. Kaya
-- table-level UPDATE ay tinanggal, at apat na column lang ang binibigyan.
revoke update on table public.profiles from authenticated;
grant update (full_name, skin_type, allergies, concerns)
  on table public.profiles to authenticated;

grant select on table public.scan_packs to authenticated;
grant select, insert on table public.orders to authenticated;
grant select on table public.credit_ledger to authenticated;
grant select on table public.voucher_codes to authenticated;

-- 13. Storage para sa proof of payment --------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    execute $sql$
      insert into storage.buckets (id, name, public)
      values ('payment-proofs', 'payment-proofs', false)
      on conflict (id) do nothing
    $sql$;

    execute $sql$drop policy if exists "proofs_upload_own" on storage.objects$sql$;
    execute $sql$
      create policy "proofs_upload_own" on storage.objects
        for insert to authenticated
        with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = auth.uid()::text)
    $sql$;
  end if;
end;
$$;

-- ==========================================================================
-- 0009_order_alerts.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Push notification sa admin kapag may bagong order (0009)
--
-- Hiwalay sa routine reminders: ang admin ay pwedeng makatanggap ng order
-- alerts kahit patay ang morning/evening reminder.
-- ---------------------------------------------------------------------------

alter table public.push_subscriptions
  add column if not exists order_alerts boolean not null default false;

create index if not exists push_subscriptions_order_alerts_idx
  on public.push_subscriptions (user_id)
  where order_alerts;

-- ---------------------------------------------------------------------------
-- Grants para sa service_role
--
-- Ang service_role ay lumalampas sa RLS pero HINDI sa table privileges. Kung
-- wala ito, "permission denied for table profiles" ang /api/push/order at ang
-- admin proof preview — tahimik na bigo.
-- ---------------------------------------------------------------------------
grant select on table public.profiles to service_role;
grant select on table public.orders to service_role;

-- ==========================================================================
-- 0010_two_free_scans.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Dalawang libreng scan para sa bagong account (0010)
--
-- Dating lima. Hindi binabago ang balanse ng mga existing na user — nanatili
-- ang 5 na natanggap nila sa ilalim ng dating tuntunin. Bagong signup lang
-- ang makakakuha ng 2.
-- ---------------------------------------------------------------------------
create or replace function public.grant_trial_credits()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.scan_credits = 0 then
    update public.profiles set scan_credits = 2 where id = new.id;
    insert into public.credit_ledger (user_id, delta, reason, balance_after)
      values (new.id, 2, 'trial', 2);
  end if;
  return new;
end;
$$;

-- ==========================================================================
-- 0011_payment_proofs_bucket.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Storage bucket para sa proof of payment (0011)
--
-- Idempotent ito para hindi masira ang existing na setup, at para kumpleto ang
-- bagong Supabase project sa isang patakbo lang:
--
--   * private ang bucket — signed URL (300s) ang gamit ng admin sa
--     /api/admin/proof, kaya hindi kailangang public
--   * 5 MB limit — tugma sa check ng /buy (MAX_BYTES)
--   * ang user ay makaka-upload at makakabasa lang sa sariling folder,
--     na ang pangalan ay ang kanyang user id
--
-- Ginawa na ng 0008 ang bucket at ang INSERT policy. Ito ang nagdadagdag ng
-- size limit at ng SELECT policy, at ginagawang ligtas i-run muli.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang 0011.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit)
  values ('payment-proofs', 'payment-proofs', false, 5242880)
  on conflict (id) do update
    set public = false,
        file_size_limit = 5242880;

  execute $sql$drop policy if exists "proofs_upload_own" on storage.objects$sql$;
  execute $sql$
    create policy "proofs_upload_own" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'payment-proofs'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;

  execute $sql$drop policy if exists "proofs_read_own" on storage.objects$sql$;
  execute $sql$
    create policy "proofs_read_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'payment-proofs'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;
end;
$$;

-- ==========================================================================
-- 0012_wallet_auth_profiles.sql
-- ==========================================================================

-- Wallet-authenticated Supabase users have no email or signup metadata by default.
-- Keep the required profiles.username non-null by generating a stable, user-specific
-- fallback when the existing username/email values are unavailable.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  profile_username text;
begin
  profile_username := coalesce(
    nullif(new.raw_user_meta_data ->> 'username', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'wallet_' || left(replace(new.id::text, '-', ''), 16)
  );

  insert into public.profiles (id, username, full_name, age_confirmed)
  values (
    new.id,
    profile_username,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce((new.raw_user_meta_data ->> 'age_confirmed')::boolean, false)
  );
  return new;
end;
$$;

-- ==========================================================================
-- 0013_credit_welcome_notice.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- One-time welcome notice for the two-credit new-user grant (0013)
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists credits_welcome_seen boolean not null default false;

create or replace function public.mark_credits_welcome_seen()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  marked boolean := false;
begin
  if auth.uid() is null then
    return false;
  end if;

  update public.profiles
  set credits_welcome_seen = true
  where id = auth.uid()
    and credits_welcome_seen = false;

  marked := found;
  return marked;
end;
$$;

revoke all on function public.mark_credits_welcome_seen() from public, anon;
grant execute on function public.mark_credits_welcome_seen() to authenticated;

-- ==========================================================================
-- 0014_confirm_wallet_age.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Allow wallet-authenticated users to confirm age without granting direct
-- updates to protected profile columns (0014)
-- ---------------------------------------------------------------------------

create or replace function public.confirm_wallet_age()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  update public.profiles
  set age_confirmed = true
  where id = auth.uid();

  return found;
end;
$$;

revoke all on function public.confirm_wallet_age() from public, anon;
grant execute on function public.confirm_wallet_age() to authenticated;

-- ==========================================================================
-- 0015_gooddollar_direct_payments.sql
-- ==========================================================================

-- Direct GoodDollar payments on Celo (chain ID 42220).
-- Orders and on-chain verification records are written only by trusted server routes.

create table if not exists public.gooddollar_payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pack_id text not null references public.scan_packs (id),
  price_php integer not null check (price_php > 0),
  credits integer not null check (credits > 0),
  chain_id integer not null default 42220 check (chain_id = 42220),
  token_address text not null,
  payer_address text not null,
  receiver_address text not null,
  rate_php numeric(38, 24) not null check (rate_php > 0),
  rate_updated_at timestamptz not null,
  required_amount_wei numeric(78, 0) not null check (required_amount_wei > 0),
  send_amount_wei numeric(78, 0) not null check (send_amount_wei >= required_amount_wei),
  estimated_fee_wei numeric(78, 0) not null default 0 check (estimated_fee_wei >= 0),
  sender_pays_fee boolean not null default false,
  status text not null default 'awaiting_signature'
    check (status in ('awaiting_signature', 'awaiting_payment', 'confirming', 'underpaid', 'paid', 'expired')),
  expires_at timestamptz not null,
  authorized_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists gooddollar_payment_orders_user_created_idx
  on public.gooddollar_payment_orders (user_id, created_at desc);
create index if not exists gooddollar_payment_orders_status_expiry_idx
  on public.gooddollar_payment_orders (status, expires_at);

create table if not exists public.gooddollar_payment_topup_quotes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.gooddollar_payment_orders (id) on delete cascade,
  required_amount_wei numeric(78, 0) not null check (required_amount_wei > 0),
  send_amount_wei numeric(78, 0) not null check (send_amount_wei >= required_amount_wei),
  estimated_fee_wei numeric(78, 0) not null default 0 check (estimated_fee_wei >= 0),
  sender_pays_fee boolean not null default false,
  status text not null default 'quoted' check (status in ('quoted', 'used')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists gooddollar_topup_quotes_order_idx
  on public.gooddollar_payment_topup_quotes (order_id, created_at desc);

create table if not exists public.gooddollar_payment_transactions (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.gooddollar_payment_orders (id) on delete cascade,
  topup_quote_id uuid references public.gooddollar_payment_topup_quotes (id) on delete set null,
  tx_hash text not null unique check (tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  received_amount_wei numeric(78, 0) not null check (received_amount_wei > 0),
  block_number bigint not null check (block_number >= 0),
  status text not null default 'confirming' check (status in ('confirming', 'confirmed')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists gooddollar_payment_transactions_order_idx
  on public.gooddollar_payment_transactions (order_id, status);
create unique index if not exists gooddollar_payment_transactions_topup_unique_idx
  on public.gooddollar_payment_transactions (topup_quote_id)
  where topup_quote_id is not null;

alter table public.credit_ledger
  add column if not exists gooddollar_order_id uuid
    references public.gooddollar_payment_orders (id) on delete set null;
create unique index if not exists credit_ledger_gooddollar_order_unique_idx
  on public.credit_ledger (gooddollar_order_id)
  where gooddollar_order_id is not null;

alter table public.gooddollar_payment_orders enable row level security;
alter table public.gooddollar_payment_topup_quotes enable row level security;
alter table public.gooddollar_payment_transactions enable row level security;
revoke all on table public.gooddollar_payment_orders from anon, authenticated;
revoke all on table public.gooddollar_payment_topup_quotes from anon, authenticated;
revoke all on table public.gooddollar_payment_transactions from anon, authenticated;
grant all on table public.gooddollar_payment_orders to service_role;
grant all on table public.gooddollar_payment_topup_quotes to service_role;
grant all on table public.gooddollar_payment_transactions to service_role;

create or replace function public.settle_gooddollar_payment(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_order public.gooddollar_payment_orders%rowtype;
  confirmed_total numeric(78, 0);
  next_balance integer;
begin
  select * into payment_order
  from public.gooddollar_payment_orders
  where id = p_order_id
  for update;

  if not found then
    return false;
  end if;
  if payment_order.status = 'paid' then
    return true;
  end if;
  if payment_order.status not in ('awaiting_payment', 'confirming', 'underpaid') then
    return false;
  end if;

  select coalesce(sum(received_amount_wei), 0)
  into confirmed_total
  from public.gooddollar_payment_transactions
  where order_id = p_order_id and status = 'confirmed';

  if confirmed_total < payment_order.required_amount_wei then
    return false;
  end if;

  update public.profiles
  set scan_credits = scan_credits + payment_order.credits
  where id = payment_order.user_id
  returning scan_credits into next_balance;

  if not found then
    raise exception 'profile_missing';
  end if;

  insert into public.credit_ledger (
    user_id, delta, reason, balance_after, gooddollar_order_id
  ) values (
    payment_order.user_id,
    payment_order.credits,
    'gooddollar_purchase',
    next_balance,
    payment_order.id
  );

  update public.gooddollar_payment_orders
  set status = 'paid', paid_at = now()
  where id = p_order_id;

  return true;
end;
$$;

revoke all on function public.settle_gooddollar_payment(uuid) from public, anon, authenticated;
grant execute on function public.settle_gooddollar_payment(uuid) to service_role;

-- ==========================================================================
-- 0016_deferred_signup_credits.sql
-- ==========================================================================

-- Defer the two-credit signup grant until the user explicitly claims it.
-- Existing accounts keep their already-issued credits and are not granted a duplicate.

-- Existing rows receive TRUE from this temporary default; new profiles use FALSE.
alter table public.profiles
  add column if not exists welcome_credits_claimed boolean not null default true;

alter table public.profiles
  alter column welcome_credits_claimed set default false;

-- The 0010 trigger granted two credits at profile creation. Stop doing so for
-- profiles created after this migration; their balance starts at zero.
drop trigger if exists profiles_grant_trial on public.profiles;
drop function if exists public.grant_trial_credits();

create or replace function public.claim_welcome_credits()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimant uuid := auth.uid();
  current_balance integer;
  already_claimed boolean;
  next_balance integer;
begin
  if claimant is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select scan_credits, welcome_credits_claimed
  into current_balance, already_claimed
  from public.profiles
  where id = claimant
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'profile_missing');
  end if;

  if already_claimed then
    return jsonb_build_object(
      'ok', false,
      'reason', 'already_claimed',
      'balance', current_balance
    );
  end if;

  update public.profiles
  set scan_credits = scan_credits + 2,
      welcome_credits_claimed = true
  where id = claimant
  returning scan_credits into next_balance;

  insert into public.credit_ledger (user_id, delta, reason, balance_after)
  values (claimant, 2, 'trial', next_balance);

  return jsonb_build_object(
    'ok', true,
    'credits', 2,
    'balance', next_balance
  );
end;
$$;

revoke all on function public.claim_welcome_credits() from public, anon;
grant execute on function public.claim_welcome_credits() to authenticated;

-- ==========================================================================
-- 0017_ingredient_media.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Larawan ng bawat sangkap (0017)
--
-- Isang larawan kada ingredient — hindi kada scan. Kaya:
--   * isang beses lang ang gastos sa image generation
--   * agad ang page load (URL lang ang binabasa)
--   * pareho lagi ang itsura ng parehong sangkap
--
-- Ang mga larawan ay unbranded at walang text, kaya hindi nagpapanggap na
-- totoong produkto. Ang `source` ay nakalaan na para sa totoong produkto
-- (product_name / buy_url / price_php) kapag dumating ang Option B.
-- ---------------------------------------------------------------------------

create table if not exists public.ingredient_media (
  slug text primary key,
  ingredient text not null,
  image_path text,
  alt text,
  source text not null default 'generated',
  product_name text,
  buy_url text,
  price_php integer,
  updated_at timestamptz not null default now()
);

alter table public.ingredient_media enable row level security;

drop policy if exists ingredient_media_read on public.ingredient_media;
create policy ingredient_media_read on public.ingredient_media
  for select to authenticated
  using (true);

grant select on table public.ingredient_media to authenticated;
grant select, insert, update, delete on table public.ingredient_media to service_role;

-- ---------------------------------------------------------------------------
-- Storage bucket
--
-- Public ang bucket dahil marketing art lang ito — walang personal data.
-- Sa public bucket, direktang URL ang gamit, walang signing.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang bucket.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'ingredient-art',
    'ingredient-art',
    true,
    5242880,
    array['image/png', 'image/jpeg', 'image/webp']
  )
  on conflict (id) do update
    set public = true,
        file_size_limit = 5242880,
        allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

  execute $sql$drop policy if exists "ingredient_art_read" on storage.objects$sql$;
  execute $sql$
    create policy "ingredient_art_read" on storage.objects
      for select to public
      using (bucket_id = 'ingredient-art')
  $sql$;
end;
$$;

-- ==========================================================================
-- 0018_chat_messages_select_grant.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- Kulang na SELECT grant sa chat_messages (0018)
--
-- Ang "chat_select_own" policy ay naghihigpit sa sariling rows, pero hindi ito
-- nagbibigay ng SQL privilege. Ang 0002 ay nagbigay ng insert at delete lang,
-- kaya bumabagsak ang count query ng daily limit sa /api/chat:
--
--   "Hindi mabasa ang chat limit mo. Pakisubukan muli."
--
-- Idempotent — safe patakbuhin kahit ilang beses.
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.chat_messages') is null then
    raise exception 'Wala ang public.chat_messages — patakbuhin muna ang 0001_init.sql';
  end if;
end;
$$;

grant select on table public.chat_messages to authenticated;

-- Ibalik ang policy kung nawala. Sariling rows lang ang mababasa.
drop policy if exists "chat_select_own" on public.chat_messages;
create policy "chat_select_own" on public.chat_messages
  for select using (auth.uid() = user_id);

-- ==========================================================================
-- 0019_single_welcome_credit.sql
-- ==========================================================================

-- Isang libreng scan na lang ang welcome credit (dating dalawa).
--
-- Binabago lang nito ang claim_welcome_credits() mula 0016. Walang ginagalaw na
-- data: ang mga naka-claim na ay mananatili sa 2, at tama pa rin sa history ang
-- lumang ledger entry na delta = 2. Ang mga hindi pa nag-claim, at lahat ng
-- bagong account, ay 1 ang makukuha.

create or replace function public.claim_welcome_credits()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  welcome_credits constant integer := 1;
  claimant uuid := auth.uid();
  current_balance integer;
  already_claimed boolean;
  next_balance integer;
begin
  if claimant is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select scan_credits, welcome_credits_claimed
  into current_balance, already_claimed
  from public.profiles
  where id = claimant
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'profile_missing');
  end if;

  if already_claimed then
    return jsonb_build_object(
      'ok', false,
      'reason', 'already_claimed',
      'balance', current_balance
    );
  end if;

  update public.profiles
  set scan_credits = scan_credits + welcome_credits,
      welcome_credits_claimed = true
  where id = claimant
  returning scan_credits into next_balance;

  insert into public.credit_ledger (user_id, delta, reason, balance_after)
  values (claimant, welcome_credits, 'trial', next_balance);

  return jsonb_build_object(
    'ok', true,
    'credits', welcome_credits,
    'balance', next_balance
  );
end;
$$;

revoke all on function public.claim_welcome_credits() from public, anon;
grant execute on function public.claim_welcome_credits() to authenticated;

-- ==========================================================================
-- 0020_profile_update_column_grants.sql
-- ==========================================================================

-- Ang update grant sa profiles ay table-wide, kaya kasama ang scan_credits at
-- welcome_credits_claimed. Nakumpirma sa test: puwedeng i-PATCH ng user ang
-- sariling balanse sa 999999, at i-reset ang welcome_credits_claimed para
-- maka-claim muli nang paulit-ulit.
--
-- Column-level grant na lang ang ibibigay: ang apat na column na talagang
-- ini-update ng settings page. Ang scan_credits ay nagagalaw lang ng
-- security definer functions (claim_welcome_credits, approve_order,
-- redeem_voucher) at service_role.

revoke update on table public.profiles from authenticated;

-- Ang listahan ay dinamiko: pagkatapos ng 0024, wala na ang skin_type,
-- concerns at allergies. Kaya ang natitira lang ang ibinibigay, at
-- ligtas ulitin ang buong RUN_PENDING.
do $$
declare
  cols text;
begin
  select string_agg(quote_ident(column_name), ', ')
  into cols
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'profiles'
    and column_name in ('full_name', 'skin_type', 'concerns', 'allergies');

  if cols is not null then
    execute format('grant update (%s) on public.profiles to authenticated', cols);
  end if;
end $$;

-- ==========================================================================
-- 0021_web_search_usage.sql
-- ==========================================================================

-- 3 web searches kada araw kada user. Nasa loob ng function ang bilang —
-- hindi parameter — para hindi mapataas ng client sa claim_web_search(999).

create table if not exists public.search_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  query text,
  created_at timestamptz not null default now()
);

create index if not exists search_usage_user_day_idx
  on public.search_usage (user_id, created_at desc);

alter table public.search_usage enable row level security;

-- Select at delete lang ang binibigay. Walang insert policy: ang claim RPC
-- (security definer) lang ang makakadagdag, kaya hindi kayang i-reset ng
-- client ang bilang. Ang delete ay para maibalik ang quota kapag nabigo
-- ang search mismo.
drop policy if exists "search_usage_select_own" on public.search_usage;
create policy "search_usage_select_own" on public.search_usage
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "search_usage_delete_own" on public.search_usage;
create policy "search_usage_delete_own" on public.search_usage
  for delete to authenticated
  using (auth.uid() = user_id);

grant select, delete on table public.search_usage to authenticated;

create or replace function public.claim_web_search()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  search_limit constant integer := 3;
  claimant uuid := auth.uid();
  used integer;
  new_id bigint;
begin
  if claimant is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  -- I-lock ang profile row para hindi magka-race ang dalawang sabay na request.
  perform 1 from public.profiles where id = claimant for update;

  select count(*) into used
  from public.search_usage
  where user_id = claimant
    and created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';

  if used >= search_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'limit_reached',
      'used', used,
      'limit', search_limit,
      'remaining', 0
    );
  end if;

  insert into public.search_usage (user_id) values (claimant) returning id into new_id;

  return jsonb_build_object(
    'ok', true,
    'id', new_id,
    'used', used + 1,
    'limit', search_limit,
    'remaining', search_limit - used - 1
  );
end;
$$;

revoke all on function public.claim_web_search() from public, anon;
grant execute on function public.claim_web_search() to authenticated;

-- ==========================================================================
-- 0022_web_search_limit_5.sql
-- ==========================================================================

-- 5 web searches kada araw kada user (dating 3 sa 0021).
--
-- Nananatili ang prinsipyo ng 0021: nasa loob ng function ang bilang, hindi
-- parameter — para hindi mapataas ng client sa claim_web_search(999).
--
-- Isang linya lang ang binago: search_limit 3 -> 5. Walang ibang ginagalaw,
-- kaya hindi na kailangang ulitin ang table, index, policy, at grant.

create or replace function public.claim_web_search()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  search_limit constant integer := 5;
  claimant uuid := auth.uid();
  used integer;
  new_id bigint;
begin
  if claimant is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  -- I-lock ang profile row para hindi magka-race ang dalawang sabay na request.
  perform 1 from public.profiles where id = claimant for update;

  select count(*) into used
  from public.search_usage
  where user_id = claimant
    and created_at >= date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';

  if used >= search_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'limit_reached',
      'used', used,
      'limit', search_limit,
      'remaining', 0
    );
  end if;

  insert into public.search_usage (user_id) values (claimant) returning id into new_id;

  return jsonb_build_object(
    'ok', true,
    'id', new_id,
    'used', used + 1,
    'limit', search_limit,
    'remaining', search_limit - used - 1
  );
end;
$$;

revoke all on function public.claim_web_search() from public, anon;
grant execute on function public.claim_web_search() to authenticated;

-- ==========================================================================
-- 0023_openai_scan_images.sql
-- ==========================================================================

-- Private storage for the original front-facing photo attached to OpenAI reports.
-- Files live at <user_id>/<scan_id>/front.<ext>; no scan pixels are stored in report JSON.
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang 0023.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('scan-images', 'scan-images', false, 2500000, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = false,
        file_size_limit = 2500000,
        allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

  execute $sql$drop policy if exists "scan_images_upload_own" on storage.objects$sql$;
  execute $sql$
    create policy "scan_images_upload_own" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'scan-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;

  execute $sql$drop policy if exists "scan_images_read_own" on storage.objects$sql$;
  execute $sql$
    create policy "scan_images_read_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'scan-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;

  execute $sql$drop policy if exists "scan_images_delete_own" on storage.objects$sql$;
  execute $sql$
    create policy "scan_images_delete_own" on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'scan-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;
end;
$$;

-- ==========================================================================
-- 0024_student_ai_reset.sql
-- ==========================================================================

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

-- ==========================================================================
-- 0025_student_ai_ledger.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0025 — Student AI: plans, trial, subscriptions at ang credit ledger
--
-- Ang bawat credit ay may pinagmulan (trial o subscription). Ang ledger ay
-- append-only: hold -> consume/release, hindi basta binabago ang balanse.
-- Pera: integer centavos (bayad), bigint micro-PHP (gastos sa provider).
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Plans --------------------------------------------------------------
create table if not exists public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null check (plan_code in ('trial', 'basic', 'plus', 'pro')),
  version integer not null check (version > 0),
  price_php_centavos integer not null check (price_php_centavos >= 0),
  credits integer not null check (credits > 0),
  ttl_days integer not null check (ttl_days > 0),
  feature_flags jsonb not null default '{}'::jsonb,
  effective_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (plan_code, version)
);

insert into public.plan_versions (plan_code, version, price_php_centavos, credits, ttl_days, feature_flags)
values
  ('trial', 1,     0,  30,  7, '{"models":["basic"],"images":false,"pdf":false}'),
  ('basic', 1,  4900, 150, 30, '{"models":["basic"],"images":"standard","pdf":false}'),
  ('plus',  1,  9900, 300, 30, '{"models":["basic","advanced"],"images":"standard","pdf":true}'),
  ('pro',   1, 19900, 600, 30, '{"models":["basic","advanced","reasoning"],"images":"high","pdf":true}')
on conflict (plan_code, version) do nothing;

-- Ang plan version ay hindi na binabago pagkatapos malikha; gumawa ng bago.
create or replace function public.forbid_row_update()
returns trigger language plpgsql as $$
begin
  raise exception 'immutable row: % cannot be updated, create a new version', tg_table_name;
end $$;

drop trigger if exists plan_versions_immutable on public.plan_versions;
create trigger plan_versions_immutable
  before update on public.plan_versions
  for each row execute function public.forbid_row_update();

-- 2. Trial campaign -----------------------------------------------------
create table if not exists public.trial_campaigns (
  id text primary key,
  name text not null,
  slots integer not null check (slots > 0),
  slots_used integer not null default 0 check (slots_used >= 0),
  budget_php_micros bigint not null check (budget_php_micros >= 0),
  spent_php_micros bigint not null default 0 check (spent_php_micros >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (slots_used <= slots)
);

insert into public.trial_campaigns (id, name, slots, budget_php_micros)
values ('pilot-2026', '100-student pilot', 100, 300000000)
on conflict (id) do nothing;

create table if not exists public.trial_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  campaign_id text not null references public.trial_campaigns (id),
  plan_version_id uuid not null references public.plan_versions (id),
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  budget_hold_php_micros bigint not null default 0 check (budget_hold_php_micros >= 0),
  check (expires_at > granted_at)
);

-- 3. Subscriptions ------------------------------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_version_id uuid not null references public.plan_versions (id),
  payment_order_id uuid unique,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'active'
    check (status in ('queued', 'active', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- Isang active na subscription kada user; ang renewal ay 'queued'.
create unique index if not exists subscriptions_one_active_idx
  on public.subscriptions (user_id) where status = 'active';

-- 4. Credit lots --------------------------------------------------------
create table if not exists public.credit_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  trial_grant_id uuid references public.trial_grants (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete cascade,
  granted integer not null check (granted > 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((trial_grant_id is null) <> (subscription_id is null))
);

create index if not exists credit_lots_user_expiry_idx
  on public.credit_lots (user_id, expires_at);

-- 5. Ledger -------------------------------------------------------------
create table if not exists public.credit_entries (
  id bigint generated always as identity primary key,
  lot_id uuid not null references public.credit_lots (id) on delete cascade,
  kind text not null check (kind in ('grant', 'hold', 'consume', 'release', 'expire', 'adjust')),
  units integer not null check (units <> 0),
  request_id uuid,
  idempotency_key text unique,
  actor uuid references auth.users (id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists credit_entries_lot_idx
  on public.credit_entries (lot_id, created_at);

-- Append-only: hindi maaaring i-update ang history. Delete ay pinapayagan
-- lamang para sa account erasure (cascade).
drop trigger if exists credit_entries_append_only on public.credit_entries;
create trigger credit_entries_append_only
  before update on public.credit_entries
  for each row execute function public.forbid_row_update();

-- 6. Model rates --------------------------------------------------------
create table if not exists public.model_rates (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  model text not null,
  version integer not null check (version > 0),
  input_usd_per_mtok numeric(12, 6) not null check (input_usd_per_mtok >= 0),
  output_usd_per_mtok numeric(12, 6) not null check (output_usd_per_mtok >= 0),
  image_usd_max numeric(12, 6) check (image_usd_max is null or image_usd_max >= 0),
  max_output_tokens integer not null check (max_output_tokens > 0),
  usd_to_php numeric(10, 4) not null check (usd_to_php > 0),
  buffer_ratio numeric(5, 4) not null default 0.25 check (buffer_ratio >= 0),
  php_per_credit_micros bigint not null default 100000 check (php_per_credit_micros > 0),
  effective_at timestamptz not null default now(),
  unique (provider, model, version)
);

drop trigger if exists model_rates_immutable on public.model_rates;
create trigger model_rates_immutable
  before update on public.model_rates
  for each row execute function public.forbid_row_update();

-- 7. Usage requests -----------------------------------------------------
create table if not exists public.usage_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  model_rate_id uuid not null references public.model_rates (id),
  lot_id uuid references public.credit_lots (id) on delete set null,
  status text not null default 'reserved'
    check (status in ('reserved', 'in_flight', 'settled', 'released', 'unknown')),
  reserved_units integer not null check (reserved_units > 0),
  actual_units integer check (actual_units is null or actual_units >= 0),
  cap_php_micros bigint not null check (cap_php_micros >= 0),
  actual_php_micros bigint check (actual_php_micros is null or actual_php_micros >= 0),
  provider_request_id text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index if not exists usage_requests_status_idx
  on public.usage_requests (status, created_at);

-- 8. Provider budget ----------------------------------------------------
create table if not exists public.budget_periods (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global', 'trial', 'paid')),
  period_start timestamptz not null,
  period_end timestamptz not null,
  limit_php_micros bigint not null check (limit_php_micros >= 0),
  unique (scope, period_start),
  check (period_end > period_start)
);

create table if not exists public.budget_entries (
  id bigint generated always as identity primary key,
  period_id uuid not null references public.budget_periods (id) on delete cascade,
  kind text not null check (kind in ('reserve', 'spend', 'release')),
  php_micros bigint not null check (php_micros <> 0),
  request_id uuid references public.usage_requests (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (request_id, kind)
);

drop trigger if exists budget_entries_append_only on public.budget_entries;
create trigger budget_entries_append_only
  before update on public.budget_entries
  for each row execute function public.forbid_row_update();

-- 9. Access -------------------------------------------------------------
alter table public.plan_versions enable row level security;
alter table public.trial_campaigns enable row level security;
alter table public.trial_grants enable row level security;
alter table public.subscriptions enable row level security;
alter table public.credit_lots enable row level security;
alter table public.credit_entries enable row level security;
alter table public.model_rates enable row level security;
alter table public.usage_requests enable row level security;
alter table public.budget_periods enable row level security;
alter table public.budget_entries enable row level security;

drop policy if exists plan_versions_read on public.plan_versions;
create policy plan_versions_read on public.plan_versions
  for select to authenticated using (true);

drop policy if exists model_rates_read on public.model_rates;
create policy model_rates_read on public.model_rates
  for select to authenticated using (true);

drop policy if exists trial_grants_select_own on public.trial_grants;
create policy trial_grants_select_own on public.trial_grants
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists credit_lots_select_own on public.credit_lots;
create policy credit_lots_select_own on public.credit_lots
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists credit_entries_select_own on public.credit_entries;
create policy credit_entries_select_own on public.credit_entries
  for select to authenticated using (
    exists (
      select 1 from public.credit_lots l
      where l.id = credit_entries.lot_id and l.user_id = auth.uid()
    )
  );

drop policy if exists usage_requests_select_own on public.usage_requests;
create policy usage_requests_select_own on public.usage_requests
  for select to authenticated using (auth.uid() = user_id);

-- Students can read; only the backend writes balances and payments.
revoke all on public.plan_versions, public.trial_campaigns, public.trial_grants,
  public.subscriptions, public.credit_lots, public.credit_entries,
  public.model_rates, public.usage_requests, public.budget_periods,
  public.budget_entries from anon, authenticated;

grant select on public.plan_versions, public.model_rates to authenticated;
grant select on public.trial_grants, public.subscriptions, public.credit_lots,
  public.credit_entries, public.usage_requests to authenticated;
grant all on public.plan_versions, public.trial_campaigns, public.trial_grants,
  public.subscriptions, public.credit_lots, public.credit_entries,
  public.model_rates, public.usage_requests, public.budget_periods,
  public.budget_entries to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ==========================================================================
-- 0026_student_ai_payments.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0026 — Student AI: payment orders, GCash review, G$ quotes at audit
--
-- Isang order, isang activation. Ang ebidensya (receipt o chain event) ay
-- hindi kapareho ng bayad: kailangan ng payment_allocation bago mag-grant.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Payment orders -----------------------------------------------------
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_version_id uuid not null references public.plan_versions (id),
  method text not null check (method in ('gcash', 'gooddollar')),
  status text not null default 'created'
    check (status in (
      'created', 'pending_review', 'awaiting_transfer', 'detected', 'confirming',
      'confirmed', 'activated', 'declined', 'expired', 'exception', 'cancelled'
    )),
  amount_php_centavos integer not null check (amount_php_centavos > 0),
  receiver_snapshot jsonb not null default '{}'::jsonb,
  quote_id uuid,
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists payment_orders_user_idx
  on public.payment_orders (user_id, created_at desc);
create index if not exists payment_orders_status_idx
  on public.payment_orders (status, created_at);

-- 2. GCash evidence -----------------------------------------------------
create table if not exists public.gcash_evidence (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.payment_orders (id) on delete cascade,
  reference_raw text not null,
  normalized_reference text not null,
  object_key text not null,
  file_sha256 text not null,
  submitted_at timestamptz not null default now(),
  review_state text not null default 'pending'
    check (review_state in ('pending', 'approved', 'declined')),
  reviewer_id uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  reason text
);

create index if not exists gcash_evidence_order_idx
  on public.gcash_evidence (order_id, submitted_at desc);
create unique index if not exists gcash_evidence_hash_idx
  on public.gcash_evidence (file_sha256);

-- 3. Verified GCash receipts (admin-matched, source of truth) -----------
create table if not exists public.gcash_receipts (
  id uuid primary key default gen_random_uuid(),
  receiver_id text not null,
  normalized_reference text not null,
  verified_amount_php_centavos integer not null check (verified_amount_php_centavos > 0),
  received_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (receiver_id, normalized_reference)
);

-- 4. G$ quotes ----------------------------------------------------------
create table if not exists public.crypto_quotes (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  token_contract text not null,
  token_decimals integer not null check (token_decimals >= 0 and token_decimals <= 36),
  deposit_address text not null unique,
  amount_atomic numeric(78, 0) not null check (amount_atomic > 0),
  rate_snapshot jsonb not null default '{}'::jsonb,
  source text not null,
  start_block bigint not null check (start_block >= 0),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > issued_at)
);

alter table public.payment_orders
  drop constraint if exists payment_orders_quote_fk;
alter table public.payment_orders
  add constraint payment_orders_quote_fk
  foreign key (quote_id) references public.crypto_quotes (id) on delete set null;

-- 5. Chain events -------------------------------------------------------
create table if not exists public.chain_events (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  tx_hash text not null,
  log_index integer not null check (log_index >= 0),
  block_hash text,
  block_height bigint,
  block_time timestamptz,
  token_contract text not null,
  sender text not null,
  receiver text not null,
  amount_atomic numeric(78, 0) not null check (amount_atomic > 0),
  finality text not null default 'detected'
    check (finality in ('detected', 'confirming', 'confirmed', 'reorged')),
  created_at timestamptz not null default now(),
  unique (chain_id, tx_hash, log_index)
);

create index if not exists chain_events_receiver_idx
  on public.chain_events (receiver, created_at);

-- 6. Allocations --------------------------------------------------------
create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.payment_orders (id) on delete cascade,
  source_type text not null check (source_type in ('gcash_receipt', 'chain_event')),
  source_id uuid not null,
  amount_php_centavos integer not null check (amount_php_centavos > 0),
  status text not null default 'allocated'
    check (status in ('allocated', 'reversed', 'refunded')),
  created_at timestamptz not null default now(),
  unique (source_type, source_id)
);

-- 7. Generated and uploaded assets --------------------------------------
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('receipt', 'attachment', 'generated_image')),
  bucket text not null,
  object_path text not null,
  checksum text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);

-- 8. Durable jobs -------------------------------------------------------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  job_key text not null unique,
  kind text not null,
  state text not null default 'queued'
    check (state in ('queued', 'running', 'done', 'failed', 'dead')),
  attempts integer not null default 0 check (attempts >= 0),
  lease_until timestamptz,
  retry_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists jobs_due_idx
  on public.jobs (state, retry_at);

-- 9. Audit --------------------------------------------------------------
create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  actor uuid references auth.users (id) on delete set null,
  action text not null,
  target text,
  before_data jsonb,
  after_data jsonb,
  correlation_id text,
  created_at timestamptz not null default now()
);

drop trigger if exists audit_events_append_only on public.audit_events;
create trigger audit_events_append_only
  before update on public.audit_events
  for each row execute function public.forbid_row_update();

-- 10. Conversations -----------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists conversations_owner_idx
  on public.conversations (owner_user_id, updated_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  model text,
  usage_id uuid references public.usage_requests (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at);

-- 11. Link subscriptions to the order that paid for them ---------------
alter table public.subscriptions
  drop constraint if exists subscriptions_payment_order_fk;
alter table public.subscriptions
  add constraint subscriptions_payment_order_fk
  foreign key (payment_order_id) references public.payment_orders (id) on delete set null;

-- 12. Access ------------------------------------------------------------
alter table public.payment_orders enable row level security;
alter table public.gcash_evidence enable row level security;
alter table public.gcash_receipts enable row level security;
alter table public.crypto_quotes enable row level security;
alter table public.chain_events enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.assets enable row level security;
alter table public.jobs enable row level security;
alter table public.audit_events enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

drop policy if exists payment_orders_select_own on public.payment_orders;
create policy payment_orders_select_own on public.payment_orders
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists gcash_evidence_select_own on public.gcash_evidence;
create policy gcash_evidence_select_own on public.gcash_evidence
  for select to authenticated using (
    exists (
      select 1 from public.payment_orders o
      where o.id = gcash_evidence.order_id and o.user_id = auth.uid()
    )
  );

drop policy if exists crypto_quotes_select_own on public.crypto_quotes;
create policy crypto_quotes_select_own on public.crypto_quotes
  for select to authenticated using (
    exists (
      select 1 from public.payment_orders o
      where o.quote_id = crypto_quotes.id and o.user_id = auth.uid()
    )
  );

drop policy if exists assets_select_own on public.assets;
create policy assets_select_own on public.assets
  for select to authenticated using (auth.uid() = owner_user_id);

drop policy if exists conversations_own on public.conversations;
create policy conversations_own on public.conversations
  for all to authenticated
  using (auth.uid() = owner_user_id)
  with check (auth.uid() = owner_user_id);

drop policy if exists messages_own on public.messages;
create policy messages_own on public.messages
  for all to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.owner_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.owner_user_id = auth.uid()
    )
  );

revoke all on public.payment_orders, public.gcash_evidence, public.gcash_receipts,
  public.crypto_quotes, public.chain_events, public.payment_allocations,
  public.assets, public.jobs, public.audit_events, public.conversations,
  public.messages from anon, authenticated;

grant select on public.payment_orders, public.gcash_evidence, public.crypto_quotes,
  public.assets to authenticated;
grant select, insert, update, delete on public.conversations, public.messages to authenticated;

grant all on public.payment_orders, public.gcash_evidence, public.gcash_receipts,
  public.crypto_quotes, public.chain_events, public.payment_allocations,
  public.assets, public.jobs, public.audit_events, public.conversations,
  public.messages to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ==========================================================================
-- 0027_student_ai_reserve.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0027 — Student AI: reserve, settle at release ng credits
--
-- Bago magpadala ng AI request, nagre-reserve muna: hold sa credit lot at
-- hold sa provider budget. Pagkatapos ng request, ini-settle ang totoong
-- gastos at ibinabalik ang sobra. Kapag nabigo, release.
--
-- Isang request = isang usage_requests row. Idempotent ang lahat ng tawag.
-- Idempotent din ang migration: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Settings ------------------------------------------------------------
create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (key, value) values
  ('global_monthly_budget_php_micros', '2000000000'::jsonb),
  ('trial_monthly_budget_php_micros', '300000000'::jsonb),
  ('max_concurrent_requests', '2'::jsonb)
on conflict (key) do nothing;

alter table public.platform_settings enable row level security;
revoke all on public.platform_settings from anon, authenticated;
grant all on public.platform_settings to service_role;

-- 2. Rate card (verify these numbers against the provider invoice) --------
insert into public.model_rates (
  provider, model, version,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openai', 'gpt-4o-mini', 1, 0.15, 0.60, null, 16384, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;

-- 3. Helpers -------------------------------------------------------------
create or replace function public.cost_php_micros(
  p_rate_id uuid,
  p_input_tokens integer,
  p_output_tokens integer
) returns bigint
language sql stable as $$
  select ceil(
    ((p_input_tokens * r.input_usd_per_mtok + p_output_tokens * r.output_usd_per_mtok) / 1000000.0)
    * r.usd_to_php * 1000000 * (1 + r.buffer_ratio)
  )::bigint
  from public.model_rates r
  where r.id = p_rate_id
$$;

create or replace function public.credits_for_php(
  p_php_micros bigint,
  p_php_per_credit_micros bigint
) returns integer
language sql immutable as $$
  select greatest(1, ceil(p_php_micros::numeric / greatest(p_php_per_credit_micros, 1))::integer)
$$;

create or replace function public.lot_available(p_lot_id uuid)
returns integer
language sql stable as $$
  select coalesce(sum(units), 0)::integer
  from public.credit_entries
  where lot_id = p_lot_id
$$;

/** Gagawa ng budget period para sa kasalukuyang buwan kung wala pa. */
create or replace function public.ensure_budget_period(p_scope text)
returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_start timestamptz := date_trunc('month', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  v_end timestamptz := v_start + interval '1 month';
  v_limit bigint;
  v_id uuid;
begin
  select id into v_id
  from public.budget_periods
  where scope = p_scope and period_start = v_start;

  if v_id is not null then
    return v_id;
  end if;

  select (value #>> '{}')::bigint into v_limit
  from public.platform_settings
  where key = p_scope || '_monthly_budget_php_micros';

  if v_limit is null then
    raise exception 'budget limit not configured for scope %', p_scope;
  end if;

  insert into public.budget_periods (scope, period_start, period_end, limit_php_micros)
  values (p_scope, v_start, v_end, v_limit)
  on conflict (scope, period_start) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id
    from public.budget_periods
    where scope = p_scope and period_start = v_start;
  end if;

  return v_id;
end $$;

-- 4. Reserve -------------------------------------------------------------
create or replace function public.reserve_credits(
  p_user_id uuid,
  p_rate_id uuid,
  p_input_tokens integer,
  p_max_output_tokens integer,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_caller uuid := auth.uid();
  v_rate public.model_rates%rowtype;
  v_cap bigint;
  v_credits integer;
  v_lot uuid;
  v_candidate uuid;
  v_available integer;
  v_usage public.usage_requests%rowtype;
  v_period uuid;
  v_limit bigint;
  v_committed bigint;
  v_in_flight integer;
  v_max_in_flight integer;
begin
  if v_caller is not null and v_caller <> p_user_id then
    raise exception 'reserve_credits: user mismatch' using errcode = '42501';
  end if;

  -- Replay: parehong key, parehong sagot.
  select * into v_usage
  from public.usage_requests
  where user_id = p_user_id and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'usage_id', v_usage.id,
      'status', v_usage.status, 'reserved_units', v_usage.reserved_units,
      'cap_php_micros', v_usage.cap_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = p_rate_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_rate');
  end if;

  if p_input_tokens < 0 or p_max_output_tokens <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  v_cap := public.cost_php_micros(p_rate_id, p_input_tokens, p_max_output_tokens);
  v_credits := public.credits_for_php(v_cap, v_rate.php_per_credit_micros);

  select coalesce((select (value #>> '{}')::integer
                   from public.platform_settings
                   where key = 'max_concurrent_requests'), 2)
  into v_max_in_flight;

  select count(*) into v_in_flight
  from public.usage_requests
  where user_id = p_user_id and status in ('reserved', 'in_flight');

  if v_in_flight >= v_max_in_flight then
    return jsonb_build_object('ok', false, 'reason', 'too_many_in_flight');
  end if;

  -- Pinakamaagang mag-expire na lot na may sapat na credits.
  v_lot := null;
  for v_candidate in
    select id from public.credit_lots
    where user_id = p_user_id and expires_at > now()
    order by expires_at
  loop
    perform 1 from public.credit_lots where id = v_candidate for update;
    v_available := public.lot_available(v_candidate);
    if v_available >= v_credits then
      v_lot := v_candidate;
      exit;
    end if;
  end loop;

  if v_lot is null then
    return jsonb_build_object(
      'ok', false, 'reason', 'insufficient_credits', 'required_units', v_credits
    );
  end if;

  v_period := public.ensure_budget_period('global');
  select limit_php_micros into v_limit
  from public.budget_periods where id = v_period for update;

  select coalesce(sum(php_micros), 0) into v_committed
  from public.budget_entries where period_id = v_period;

  if v_committed + v_cap > v_limit then
    return jsonb_build_object('ok', false, 'reason', 'budget_exhausted');
  end if;

  insert into public.usage_requests (
    user_id, model_rate_id, lot_id, status,
    reserved_units, cap_php_micros, idempotency_key
  ) values (
    p_user_id, p_rate_id, v_lot, 'reserved',
    v_credits, v_cap, p_idempotency_key
  ) returning * into v_usage;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_lot, 'hold', -v_credits, v_usage.id, 'hold:' || v_usage.id, 'reserve');

  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'reserve', v_cap, v_usage.id);

  return jsonb_build_object(
    'ok', true, 'replay', false, 'usage_id', v_usage.id, 'status', v_usage.status,
    'reserved_units', v_credits, 'cap_php_micros', v_cap, 'lot_id', v_lot
  );
end $$;

-- 5. Settle --------------------------------------------------------------
create or replace function public.settle_credits(
  p_usage_id uuid,
  p_actual_input_tokens integer,
  p_actual_output_tokens integer,
  p_provider_request_id text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_rate public.model_rates%rowtype;
  v_actual_cap bigint;
  v_actual_credits integer;
  v_available integer;
  v_charged integer;
  v_period uuid;
  v_variance boolean := false;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', v_usage.status,
      'actual_units', v_usage.actual_units, 'actual_php_micros', v_usage.actual_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = v_usage.model_rate_id;

  v_actual_cap := public.cost_php_micros(
    v_usage.model_rate_id,
    greatest(p_actual_input_tokens, 0),
    greatest(p_actual_output_tokens, 0)
  );
  v_actual_credits := public.credits_for_php(v_actual_cap, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  -- Ibinalik ang buong hold, tapos sinisingil ang totoong gastos.
  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, 'settle');

  v_available := public.lot_available(v_usage.lot_id);
  v_charged := least(v_actual_credits, v_available);

  if v_charged < v_actual_credits then
    v_variance := true;
  end if;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'consume', -v_charged, v_usage.id,
          'consume:' || v_usage.id, case when v_variance then 'settle:variance' else 'settle' end);

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_actual_cap, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'settled',
      actual_units = v_charged,
      actual_php_micros = v_actual_cap,
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units, 'actual_units', v_charged,
    'actual_php_micros', v_actual_cap, 'variance', v_variance
  );
end $$;

-- 6. Release -------------------------------------------------------------
create or replace function public.release_credits(
  p_usage_id uuid,
  p_reason text default 'provider_error'
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_period uuid;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object('ok', true, 'replay', true, 'status', v_usage.status);
  end if;

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, left(coalesce(p_reason, 'release'), 120))
  on conflict (idempotency_key) do nothing;

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'released', updated_at = now()
  where id = p_usage_id;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'released',
    'released_units', v_usage.reserved_units
  );
end $$;

-- 7. Trial claim ---------------------------------------------------------
create or replace function public.claim_trial_credits()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_campaign public.trial_campaigns%rowtype;
  v_plan public.plan_versions%rowtype;
  v_grant uuid;
  v_lot uuid;
  v_expires timestamptz;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  if exists (select 1 from public.trial_grants where user_id = v_user) then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;

  select * into v_campaign
  from public.trial_campaigns
  where active
  order by created_at
  limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_campaign');
  end if;

  if v_campaign.slots_used >= v_campaign.slots then
    return jsonb_build_object('ok', false, 'reason', 'campaign_full');
  end if;

  select * into v_plan
  from public.plan_versions
  where plan_code = 'trial'
  order by version desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_trial_plan');
  end if;

  v_expires := now() + make_interval(days => v_plan.ttl_days);

  insert into public.trial_grants (
    user_id, campaign_id, plan_version_id, expires_at, budget_hold_php_micros
  ) values (
    v_user, v_campaign.id, v_plan.id, v_expires, 0
  ) returning id into v_grant;

  insert into public.credit_lots (user_id, trial_grant_id, granted, expires_at)
  values (v_user, v_grant, v_plan.credits, v_expires)
  returning id into v_lot;

  insert into public.credit_entries (lot_id, kind, units, idempotency_key, reason)
  values (v_lot, 'grant', v_plan.credits, 'trial-grant:' || v_user, 'trial');

  update public.trial_campaigns
  set slots_used = slots_used + 1
  where id = v_campaign.id;

  return jsonb_build_object(
    'ok', true, 'credits', v_plan.credits, 'lot_id', v_lot, 'expires_at', v_expires
  );
end $$;

-- 8. Access --------------------------------------------------------------
revoke all on function public.reserve_credits(uuid, uuid, integer, integer, text) from public, anon;
revoke all on function public.settle_credits(uuid, integer, integer, text) from public, anon;
revoke all on function public.release_credits(uuid, text) from public, anon;
revoke all on function public.ensure_budget_period(text) from public, anon, authenticated;
revoke all on function public.cost_php_micros(uuid, integer, integer) from public, anon;
revoke all on function public.credits_for_php(bigint, bigint) from public, anon;
revoke all on function public.lot_available(uuid) from public, anon;

grant execute on function public.reserve_credits(uuid, uuid, integer, integer, text) to authenticated, service_role;
grant execute on function public.settle_credits(uuid, integer, integer, text) to authenticated, service_role;
grant execute on function public.release_credits(uuid, text) to authenticated, service_role;
grant execute on function public.cost_php_micros(uuid, integer, integer) to authenticated, service_role;
grant execute on function public.credits_for_php(bigint, bigint) to authenticated, service_role;
grant execute on function public.lot_available(uuid) to authenticated, service_role;

revoke all on function public.claim_trial_credits() from public, anon;
grant execute on function public.claim_trial_credits() to authenticated, service_role;

-- ==========================================================================
-- 0028_student_ai_credit_summary.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0028 — Student AI: credit_summary() para sa UI
--
-- Isang tawag lang ang kailangan ng UI: magkano ang natitira, kailan
-- mag-e-expire, at anong plan ang aktibo. Basahin lang — walang sinusulat.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create or replace function public.credit_summary()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_available integer;
  v_expires timestamptz;
  v_plan_code text;
  v_plan_credits integer;
  v_is_trial boolean := false;
  v_ends timestamptz;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select coalesce(sum(e.units), 0)::integer, min(l.expires_at)
  into v_available, v_expires
  from public.credit_lots l
  left join public.credit_entries e on e.lot_id = l.id
  where l.user_id = v_user and l.expires_at > now();

  select pv.plan_code, pv.credits, s.ends_at
  into v_plan_code, v_plan_credits, v_ends
  from public.subscriptions s
  join public.plan_versions pv on pv.id = s.plan_version_id
  where s.user_id = v_user and s.status = 'active' and s.ends_at > now()
  order by s.ends_at desc
  limit 1;

  if v_plan_code is null then
    select pv.plan_code, pv.credits, t.expires_at
    into v_plan_code, v_plan_credits, v_ends
    from public.trial_grants t
    join public.plan_versions pv on pv.id = t.plan_version_id
    where t.user_id = v_user and t.expires_at > now()
    order by t.expires_at desc
    limit 1;

    v_is_trial := v_plan_code is not null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'available', coalesce(v_available, 0),
    'expires_at', v_expires,
    'plan_code', v_plan_code,
    'plan_credits', v_plan_credits,
    'plan_ends_at', v_ends,
    'is_trial', v_is_trial
  );
end $$;

revoke all on function public.credit_summary() from public, anon;
grant execute on function public.credit_summary() to authenticated, service_role;

-- ==========================================================================
-- 0029_student_ai_gcash.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0029 — Student AI: GCash order, receipt, at approval
--
-- Isang order, isang activation. Ang ebidensya ay hindi pa bayad: kailangan
-- munang aprubahan ng admin, at ang approval ang gumagawa ng receipt,
-- allocation, subscription at credit lot — lahat sa isang transaction.
--
-- Ang presyo ay kinukuha sa plan_versions oras ng order at nakatago sa order.
-- Hindi ito kinukuwenta muli sa approval, kaya hindi kayang baguhin ng
-- browser o ng admin ang halaga.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Admin helper (kapareho ng 0008; siguraduhing nandiyan) --------------
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- 2. Receiver ng GCash ---------------------------------------------------
insert into public.platform_settings (key, value)
values (
  'gcash_receiver',
  '{"name":"Student AI","number":"0917 000 0000","note":"Ilagay ang reference number sa notes."}'::jsonb
)
on conflict (key) do nothing;

-- 3. Order ---------------------------------------------------------------
create or replace function public.create_gcash_order(p_plan_code text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_plan public.plan_versions%rowtype;
  v_receiver jsonb;
  v_existing public.payment_orders%rowtype;
  v_order public.payment_orders%rowtype;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select * into v_plan
  from public.plan_versions
  where plan_code = p_plan_code and plan_code <> 'trial'
  order by version desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_plan');
  end if;

  -- Isang bukas na order kada plan: huwag magduplicate ng singil.
  select * into v_existing
  from public.payment_orders
  where user_id = v_user
    and method = 'gcash'
    and plan_version_id = v_plan.id
    and status in ('created', 'pending_review')
    and created_at > now() - interval '1 day'
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true, 'reused', true, 'order_id', v_existing.id,
      'amount_php_centavos', v_existing.amount_php_centavos,
      'receiver', v_existing.receiver_snapshot, 'expires_at', v_existing.expires_at,
      'status', v_existing.status
    );
  end if;

  select value into v_receiver from public.platform_settings where key = 'gcash_receiver';

  insert into public.payment_orders (
    user_id, plan_version_id, method, status, amount_php_centavos,
    receiver_snapshot, expires_at
  ) values (
    v_user, v_plan.id, 'gcash', 'created', v_plan.price_php_centavos,
    coalesce(v_receiver, '{}'::jsonb), now() + interval '2 days'
  ) returning * into v_order;

  return jsonb_build_object(
    'ok', true, 'reused', false, 'order_id', v_order.id,
    'amount_php_centavos', v_order.amount_php_centavos,
    'receiver', v_order.receiver_snapshot, 'expires_at', v_order.expires_at,
    'status', v_order.status, 'plan_code', v_plan.plan_code, 'credits', v_plan.credits
  );
end $$;

-- 4. Receipt -------------------------------------------------------------
create or replace function public.submit_gcash_receipt(
  p_order_id uuid,
  p_reference text,
  p_object_key text,
  p_sha256 text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_order public.payment_orders%rowtype;
  v_ref text;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select * into v_order from public.payment_orders where id = p_order_id for update;

  if not found or v_order.user_id <> v_user then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_order.status not in ('created', 'pending_review') then
    return jsonb_build_object('ok', false, 'reason', 'order_closed');
  end if;

  v_ref := upper(regexp_replace(coalesce(p_reference, ''), '[^A-Za-z0-9]', '', 'g'));

  if length(v_ref) < 4 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_reference');
  end if;

  begin
    insert into public.gcash_evidence (
      order_id, reference_raw, normalized_reference, object_key, file_sha256
    ) values (
      p_order_id, coalesce(p_reference, ''), v_ref, p_object_key, p_sha256
    );
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_receipt');
  end;

  update public.payment_orders
  set status = 'pending_review'
  where id = p_order_id;

  return jsonb_build_object('ok', true, 'status', 'pending_review', 'reference', v_ref);
end $$;

-- 5. Admin review --------------------------------------------------------
create or replace function public.review_gcash_order(
  p_order_id uuid,
  p_decision text,
  p_reference text default null,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := auth.uid();
  v_order public.payment_orders%rowtype;
  v_plan public.plan_versions%rowtype;
  v_evidence public.gcash_evidence%rowtype;
  v_receiver text;
  v_ref text;
  v_receipt uuid;
  v_sub public.subscriptions%rowtype;
  v_active public.subscriptions%rowtype;
  v_lot uuid;
  v_starts timestamptz;
  v_ends timestamptz;
begin
  if not public.is_admin() then
    raise exception 'review_gcash_order: admin only' using errcode = '42501';
  end if;

  select * into v_order from public.payment_orders where id = p_order_id for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_order.status = 'activated' then
    select * into v_sub from public.subscriptions where payment_order_id = v_order.id;
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', 'activated',
      'subscription_id', v_sub.id
    );
  end if;

  if v_order.status <> 'pending_review' then
    return jsonb_build_object('ok', false, 'reason', 'not_reviewable', 'status', v_order.status);
  end if;

  select * into v_evidence
  from public.gcash_evidence
  where order_id = v_order.id
  order by submitted_at desc
  limit 1;

  if p_decision = 'decline' then
    update public.payment_orders
    set status = 'declined'
    where id = v_order.id;

    if found then
      update public.gcash_evidence
      set review_state = 'declined', reviewer_id = v_admin, reviewed_at = now(),
          reason = left(coalesce(p_reason, 'declined'), 500)
      where order_id = v_order.id;
    end if;

    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;

  if p_decision <> 'approve' then
    return jsonb_build_object('ok', false, 'reason', 'unknown_decision');
  end if;

  if v_evidence.id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_receipt');
  end if;

  if exists (select 1 from public.payment_allocations where order_id = v_order.id) then
    return jsonb_build_object('ok', false, 'reason', 'already_allocated');
  end if;

  select * into v_plan from public.plan_versions where id = v_order.plan_version_id;

  v_receiver := coalesce(
    nullif(v_order.receiver_snapshot ->> 'number', ''),
    'gcash-main'
  );
  v_ref := upper(regexp_replace(
    coalesce(nullif(p_reference, ''), v_evidence.normalized_reference),
    '[^A-Za-z0-9]', '', 'g'
  ));

  begin
    insert into public.gcash_receipts (
      receiver_id, normalized_reference, verified_amount_php_centavos, received_at
    ) values (
      v_receiver, v_ref, v_order.amount_php_centavos, coalesce(v_order.issued_at, now())
    ) returning id into v_receipt;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_reference');
  end;

  insert into public.payment_allocations (
    order_id, source_type, source_id, amount_php_centavos
  ) values (
    v_order.id, 'gcash_receipt', v_receipt, v_order.amount_php_centavos
  );

  select * into v_active
  from public.subscriptions
  where user_id = v_order.user_id and status = 'active' and ends_at > now()
  order by ends_at desc
  limit 1;

  if found then
    v_starts := v_active.ends_at;
  else
    v_starts := now();
  end if;

  v_ends := v_starts + make_interval(days => v_plan.ttl_days);

  insert into public.subscriptions (
    user_id, plan_version_id, payment_order_id, starts_at, ends_at, status
  ) values (
    v_order.user_id, v_plan.id, v_order.id, v_starts, v_ends,
    case when v_active.id is null then 'active' else 'queued' end
  ) returning * into v_sub;

  insert into public.credit_lots (user_id, subscription_id, granted, expires_at)
  values (v_order.user_id, v_sub.id, v_plan.credits, v_ends)
  returning id into v_lot;

  insert into public.credit_entries (lot_id, kind, units, idempotency_key, reason)
  values (v_lot, 'grant', v_plan.credits, 'grant:' || v_lot, 'subscription');

  update public.payment_orders
  set status = 'activated'
  where id = v_order.id;

  update public.gcash_evidence
  set review_state = 'approved', reviewer_id = v_admin, reviewed_at = now(),
      normalized_reference = v_ref
  where order_id = v_order.id;

  insert into public.audit_events (actor, action, target, after_data)
  values (
    v_admin, 'gcash_order.activated', v_order.id::text,
    jsonb_build_object(
      'credits', v_plan.credits, 'subscription_id', v_sub.id,
      'amount_php_centavos', v_order.amount_php_centavos, 'reference', v_ref
    )
  );

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'activated',
    'subscription_id', v_sub.id, 'subscription_status', v_sub.status,
    'credits', v_plan.credits, 'ends_at', v_ends
  );
end $$;

-- 6. Access --------------------------------------------------------------
-- Basahin lang ng admin ang pila; ang approval ay sa RPC pa rin.
drop policy if exists payment_orders_select_admin on public.payment_orders;
create policy payment_orders_select_admin on public.payment_orders
  for select to authenticated using (public.is_admin());

drop policy if exists gcash_evidence_select_admin on public.gcash_evidence;
create policy gcash_evidence_select_admin on public.gcash_evidence
  for select to authenticated using (public.is_admin());

revoke all on function public.create_gcash_order(text) from public, anon;
revoke all on function public.submit_gcash_receipt(uuid, text, text, text) from public, anon;
revoke all on function public.review_gcash_order(uuid, text, text, text) from public, anon;

grant execute on function public.create_gcash_order(text) to authenticated, service_role;
grant execute on function public.submit_gcash_receipt(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.review_gcash_order(uuid, text, text, text) to authenticated, service_role;

-- ==========================================================================
-- 0030_student_ai_images.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0030 — Student AI: image generation sa parehong reservation
--
-- Ang larawan ay may takdang halaga kada piraso, kaya iba ang kuwenta kaysa
-- text (tokens). Isang hold pa rin, isang settle, isang release.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Kind ----------------------------------------------------------------
alter table public.model_rates
  add column if not exists kind text not null default 'text';

alter table public.model_rates
  drop constraint if exists model_rates_kind_check;
alter table public.model_rates
  add constraint model_rates_kind_check check (kind in ('text', 'image'));

alter table public.usage_requests
  add column if not exists kind text not null default 'text';

alter table public.usage_requests
  drop constraint if exists usage_requests_kind_check;
alter table public.usage_requests
  add constraint usage_requests_kind_check check (kind in ('text', 'image'));

-- Ang halaga kada larawan ay placeholder — i-verify sa invoice.
insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openai', 'gpt-image-1', 1, 'image', 0, 0, 0.04, 1, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;

-- 2. Isang hold na pinagsasaluhan ng text at image ------------------------
create or replace function public.reserve_hold(
  p_user_id uuid,
  p_rate_id uuid,
  p_cap_php_micros bigint,
  p_kind text,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_caller uuid := auth.uid();
  v_rate public.model_rates%rowtype;
  v_credits integer;
  v_lot uuid;
  v_candidate uuid;
  v_available integer;
  v_usage public.usage_requests%rowtype;
  v_period uuid;
  v_limit bigint;
  v_committed bigint;
  v_in_flight integer;
  v_max_in_flight integer;
begin
  if v_caller is not null and v_caller <> p_user_id then
    raise exception 'reserve_hold: user mismatch' using errcode = '42501';
  end if;

  select * into v_usage
  from public.usage_requests
  where user_id = p_user_id and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'usage_id', v_usage.id,
      'status', v_usage.status, 'reserved_units', v_usage.reserved_units,
      'cap_php_micros', v_usage.cap_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = p_rate_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_rate');
  end if;

  v_credits := public.credits_for_php(p_cap_php_micros, v_rate.php_per_credit_micros);

  select coalesce((select (value #>> '{}')::integer
                   from public.platform_settings
                   where key = 'max_concurrent_requests'), 2)
  into v_max_in_flight;

  select count(*) into v_in_flight
  from public.usage_requests
  where user_id = p_user_id and status in ('reserved', 'in_flight');

  if v_in_flight >= v_max_in_flight then
    return jsonb_build_object('ok', false, 'reason', 'too_many_in_flight');
  end if;

  v_lot := null;
  for v_candidate in
    select id from public.credit_lots
    where user_id = p_user_id and expires_at > now()
    order by expires_at
  loop
    perform 1 from public.credit_lots where id = v_candidate for update;
    v_available := public.lot_available(v_candidate);
    if v_available >= v_credits then
      v_lot := v_candidate;
      exit;
    end if;
  end loop;

  if v_lot is null then
    return jsonb_build_object(
      'ok', false, 'reason', 'insufficient_credits', 'required_units', v_credits
    );
  end if;

  v_period := public.ensure_budget_period('global');
  select limit_php_micros into v_limit
  from public.budget_periods where id = v_period for update;

  select coalesce(sum(php_micros), 0) into v_committed
  from public.budget_entries where period_id = v_period;

  if v_committed + p_cap_php_micros > v_limit then
    return jsonb_build_object('ok', false, 'reason', 'budget_exhausted');
  end if;

  insert into public.usage_requests (
    user_id, model_rate_id, lot_id, kind, status,
    reserved_units, cap_php_micros, idempotency_key
  ) values (
    p_user_id, p_rate_id, v_lot, p_kind, 'reserved',
    v_credits, p_cap_php_micros, p_idempotency_key
  ) returning * into v_usage;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_lot, 'hold', -v_credits, v_usage.id, 'hold:' || v_usage.id, 'reserve:' || p_kind);

  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'reserve', p_cap_php_micros, v_usage.id);

  return jsonb_build_object(
    'ok', true, 'replay', false, 'usage_id', v_usage.id, 'status', v_usage.status,
    'reserved_units', v_credits, 'cap_php_micros', p_cap_php_micros, 'lot_id', v_lot
  );
end $$;

-- 3. Text at image na wrappers ------------------------------------------
create or replace function public.reserve_credits(
  p_user_id uuid,
  p_rate_id uuid,
  p_input_tokens integer,
  p_max_output_tokens integer,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cap bigint;
begin
  if not exists (select 1 from public.model_rates where id = p_rate_id) then
    return jsonb_build_object('ok', false, 'reason', 'unknown_rate');
  end if;

  if p_input_tokens < 0 or p_max_output_tokens <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  v_cap := public.cost_php_micros(p_rate_id, p_input_tokens, p_max_output_tokens);

  return public.reserve_hold(p_user_id, p_rate_id, v_cap, 'text', p_idempotency_key);
end $$;

create or replace function public.reserve_image_credits(
  p_user_id uuid,
  p_rate_id uuid,
  p_images integer,
  p_idempotency_key text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rate public.model_rates%rowtype;
  v_cap bigint;
begin
  select * into v_rate from public.model_rates where id = p_rate_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_rate');
  end if;

  if v_rate.image_usd_max is null then
    return jsonb_build_object('ok', false, 'reason', 'no_image_rate');
  end if;

  if p_images < 1 or p_images > 4 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_request');
  end if;

  v_cap := ceil(
    v_rate.image_usd_max * v_rate.usd_to_php * 1000000 * (1 + v_rate.buffer_ratio)
  )::bigint * p_images;

  return public.reserve_hold(p_user_id, p_rate_id, v_cap, 'image', p_idempotency_key);
end $$;

-- 4. Settle: ang larawan ay may takdang halaga ---------------------------
create or replace function public.settle_credits(
  p_usage_id uuid,
  p_actual_input_tokens integer,
  p_actual_output_tokens integer,
  p_provider_request_id text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_rate public.model_rates%rowtype;
  v_actual_cap bigint;
  v_actual_credits integer;
  v_available integer;
  v_charged integer;
  v_period uuid;
  v_variance boolean := false;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', v_usage.status,
      'actual_units', v_usage.actual_units, 'actual_php_micros', v_usage.actual_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = v_usage.model_rate_id;

  if v_usage.kind = 'image' then
    -- Takda ang halaga kada larawan; walang token count na babasahin.
    v_actual_cap := v_usage.cap_php_micros;
  else
    v_actual_cap := public.cost_php_micros(
      v_usage.model_rate_id,
      greatest(p_actual_input_tokens, 0),
      greatest(p_actual_output_tokens, 0)
    );
  end if;

  v_actual_credits := public.credits_for_php(v_actual_cap, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, 'settle');

  v_available := public.lot_available(v_usage.lot_id);
  v_charged := least(v_actual_credits, v_available);

  if v_charged < v_actual_credits then
    v_variance := true;
  end if;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'consume', -v_charged, v_usage.id,
          'consume:' || v_usage.id, case when v_variance then 'settle:variance' else 'settle' end);

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_actual_cap, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'settled',
      actual_units = v_charged,
      actual_php_micros = v_actual_cap,
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units, 'actual_units', v_charged,
    'actual_php_micros', v_actual_cap, 'variance', v_variance
  );
end $$;

-- 5. Storage para sa mga nalikhang larawan -------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang bucket ng 0030.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('generated-images', 'generated-images', false, 8000000, array['image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do update
    set public = false,
        file_size_limit = 8000000,
        allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

  execute $sql$drop policy if exists "generated_images_read_own" on storage.objects$sql$;
  execute $sql$
    create policy "generated_images_read_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'generated-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;
end;
$$;

-- 6. Access --------------------------------------------------------------
revoke all on function public.reserve_hold(uuid, uuid, bigint, text, text) from public, anon, authenticated;
revoke all on function public.reserve_image_credits(uuid, uuid, integer, text) from public, anon;

grant execute on function public.reserve_image_credits(uuid, uuid, integer, text) to authenticated, service_role;

-- ==========================================================================
-- 0031_student_ai_finance.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0031 — Student AI: finance_summary() para sa admin
--
-- Isang tawag para sa dashboard: kita, gastos sa provider, margin, pending,
-- credits na nakabitin, at ang mga senyales ng problema.
--
-- Ang kita ay centavos; ang gastos ay micro-PHP. 1 centavo = 10,000 micros.
-- Admin lang.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create or replace function public.finance_summary(p_days integer default 30)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(least(coalesce(p_days, 30), 365), 1));
  v_revenue_centavos bigint;
  v_activated integer;
  v_pending integer;
  v_declined integer;
  v_spend_micros bigint;
  v_reserved_micros bigint;
  v_credits_granted bigint;
  v_credits_consumed bigint;
  v_credits_outstanding bigint;
  v_active_subs integer;
  v_trials integer;
  v_failed_jobs integer;
  v_unknown integer;
  v_budget_limit bigint;
  v_budget_committed bigint;
  v_revenue_series jsonb;
  v_spend_series jsonb;
begin
  if not public.is_admin() then
    raise exception 'finance_summary: admin only' using errcode = '42501';
  end if;

  select
    coalesce(sum(amount_php_centavos) filter (where status = 'activated'), 0),
    count(*) filter (where status = 'activated'),
    count(*) filter (where status = 'pending_review'),
    count(*) filter (where status = 'declined')
  into v_revenue_centavos, v_activated, v_pending, v_declined
  from public.payment_orders
  where created_at >= v_since;

  select
    coalesce(sum(php_micros) filter (where kind = 'spend'), 0),
    coalesce(sum(php_micros) filter (where kind in ('reserve', 'release')), 0)
  into v_spend_micros, v_reserved_micros
  from public.budget_entries
  where created_at >= v_since;

  select
    coalesce(sum(units) filter (where kind = 'grant'), 0),
    coalesce(-sum(units) filter (where kind = 'consume'), 0)
  into v_credits_granted, v_credits_consumed
  from public.credit_entries
  where created_at >= v_since;

  select coalesce(sum(e.units), 0)
  into v_credits_outstanding
  from public.credit_lots l
  join public.credit_entries e on e.lot_id = l.id
  where l.expires_at > now();

  select count(*) into v_active_subs
  from public.subscriptions where status = 'active' and ends_at > now();

  select count(*) into v_trials
  from public.trial_grants where expires_at > now();

  select count(*) into v_failed_jobs
  from public.jobs where state in ('failed', 'dead');

  select count(*) into v_unknown
  from public.usage_requests where status = 'unknown';

  select p.limit_php_micros, coalesce(sum(e.php_micros), 0)
  into v_budget_limit, v_budget_committed
  from public.budget_periods p
  left join public.budget_entries e on e.period_id = p.id
  where p.scope = 'global'
    and now() between p.period_start and p.period_end
  group by p.id, p.limit_php_micros
  order by p.period_start desc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'value', value) order by day), '[]'::jsonb)
  into v_revenue_series
  from (
    select date_trunc('day', created_at) as day, sum(amount_php_centavos)::bigint as value
    from public.payment_orders
    where status = 'activated' and created_at >= v_since
    group by 1
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'value', value) order by day), '[]'::jsonb)
  into v_spend_series
  from (
    select date_trunc('day', created_at) as day, sum(php_micros)::bigint as value
    from public.budget_entries
    where kind = 'spend' and created_at >= v_since
    group by 1
  ) t;

  return jsonb_build_object(
    'ok', true,
    'days', greatest(least(coalesce(p_days, 30), 365), 1),
    'revenue_centavos', v_revenue_centavos,
    'spend_micros', v_spend_micros,
    'reserved_micros', v_reserved_micros,
    'margin_micros', v_revenue_centavos * 10000 - v_spend_micros,
    'orders_activated', v_activated,
    'orders_pending', v_pending,
    'orders_declined', v_declined,
    'credits_granted', v_credits_granted,
    'credits_consumed', v_credits_consumed,
    'credits_outstanding', v_credits_outstanding,
    'active_subscriptions', v_active_subs,
    'active_trials', v_trials,
    'failed_jobs', v_failed_jobs,
    'unknown_usage', v_unknown,
    'budget_limit_micros', v_budget_limit,
    'budget_committed_micros', v_budget_committed,
    'revenue_series', v_revenue_series,
    'spend_series', v_spend_series
  );
end $$;

revoke all on function public.finance_summary(integer) from public, anon;
grant execute on function public.finance_summary(integer) to authenticated, service_role;

-- ==========================================================================
-- 0032_student_ai_restore_chat.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0032 — Ibalik ang chat_messages
--
-- Ginawa ito ng 0001, at walang migration na gumagawa muli. Kapag na-drop
-- nang manu-mano, babagsak ang /api/chat pagkatapos ng sagot — bayad na ang
-- credits, wala namang naitalang usapan.
--
-- Kapareho ito ng 0001. Idempotent: kung nandiyan pa, wala itong gagawin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_user_created_idx
  on public.chat_messages (user_id, created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "chat_select_own" on public.chat_messages;
create policy "chat_select_own" on public.chat_messages
  for select using (auth.uid() = user_id);

drop policy if exists "chat_insert_own" on public.chat_messages;
create policy "chat_insert_own" on public.chat_messages
  for insert with check (auth.uid() = user_id);

drop policy if exists "chat_delete_own" on public.chat_messages;
create policy "chat_delete_own" on public.chat_messages
  for delete using (auth.uid() = user_id);

-- Sa Supabase, may default privileges ang authenticated. Dito hayagang
-- ibinibigay para hindi umasa sa default ng project.
grant select, insert, delete on public.chat_messages to authenticated;
grant all on public.chat_messages to service_role;

-- ==========================================================================
-- 0033_student_ai_plans_v2.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0033 — Student AI: bagong plan versions at plan entitlements
--
-- Immutable ang plan_versions, kaya bagong version ang paraan ng pagbabago ng
-- presyo. Hindi ginalaw ang version 1: iyon ang binili ng mga existing na
-- subscriber, at iyon pa rin ang nakalagay sa mga confirmed order.
--
-- Ang limits ay nasa feature_flags. Ang code ang nagpapatupad; hindi ito
-- dekorasyon. Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Bagong versions -------------------------------------------------------
insert into public.plan_versions (plan_code, version, price_php_centavos, credits, ttl_days, feature_flags)
values
  ('trial', 2,     0,   30,  7, '{
     "max_chars": 2000, "max_input_tokens": 4096, "max_output_tokens": 512,
     "daily_chat_limit": 10, "images_per_period": 1,
     "image_quality": "standard", "models": ["basic"],
     "pdf": false, "report": false, "reasoning": false
   }'::jsonb),
  ('basic', 2,  4900,  150, 30, '{
     "max_chars": 4000, "max_input_tokens": 8192, "max_output_tokens": 1024,
     "daily_chat_limit": null, "images_per_period": null,
     "image_quality": "standard", "models": ["basic"],
     "pdf": false, "report": false, "reasoning": false
   }'::jsonb),
  ('plus',  2,  9900,  300, 30, '{
     "max_chars": 8000, "max_input_tokens": 16384, "max_output_tokens": 2048,
     "daily_chat_limit": null, "images_per_period": null,
     "image_quality": "standard", "models": ["basic", "advanced"],
     "pdf": true, "report": false, "reasoning": false
   }'::jsonb),
  ('pro',   2, 39900, 1200, 30, '{
     "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 8192,
     "daily_chat_limit": null, "images_per_period": null,
     "image_quality": "hd", "models": ["basic", "advanced", "reasoning"],
     "pdf": true, "report": true, "reasoning": true
   }'::jsonb)
on conflict (plan_code, version) do nothing;

-- 2. Flags ng pinakabagong version ----------------------------------------
-- Ang limits ay laging mula sa kasalukuyang version ng plan code. Ang
-- credits at presyo naman ay mula sa version na binili ng user, para hindi
-- mabago ang nabiling terms.
create or replace function public.plan_flags(p_plan_code text)
returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select coalesce(
    (select pv.feature_flags
       from public.plan_versions pv
      where pv.plan_code = p_plan_code
      order by pv.version desc
      limit 1),
    '{}'::jsonb
  )
$$;

-- 3. Anong plan ang aktibo ngayon ----------------------------------------
create or replace function public.effective_plan(p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_code text;
  v_version uuid;
  v_credits integer;
  v_price integer;
  v_ends timestamptz;
  v_trial boolean := false;
begin
  select pv.plan_code, pv.id, pv.credits, pv.price_php_centavos, s.ends_at
    into v_code, v_version, v_credits, v_price, v_ends
    from public.subscriptions s
    join public.plan_versions pv on pv.id = s.plan_version_id
   where s.user_id = p_user_id and s.status = 'active' and s.ends_at > now()
   order by s.ends_at desc
   limit 1;

  if v_code is null then
    select pv.plan_code, pv.id, pv.credits, pv.price_php_centavos, t.expires_at
      into v_code, v_version, v_credits, v_price, v_ends
      from public.trial_grants t
      join public.plan_versions pv on pv.id = t.plan_version_id
     where t.user_id = p_user_id and t.expires_at > now()
     order by t.expires_at desc
     limit 1;
    v_trial := v_code is not null;
  end if;

  -- Walang aktibong plan: pinakamababang limit pa rin ang ipapatupad.
  if v_code is null then
    v_code := 'trial';
    v_trial := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'plan_code', v_code,
    'plan_version_id', v_version,
    'credits_total', coalesce(v_credits, 0),
    'price_php_centavos', coalesce(v_price, 0),
    'expires_at', v_ends,
    'is_trial', v_trial,
    'flags', public.plan_flags(v_code)
  );
end $$;

-- 4. Para sa UI: sariling plan lang --------------------------------------
create or replace function public.my_plan()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;
  return public.effective_plan(v_user);
end $$;

-- 5. Mga bilang para sa daily at trial caps ------------------------------
create or replace function public.chat_requests_today(p_user_id uuid)
returns integer
language sql stable set search_path = public, pg_temp as $$
  select count(*)::integer
    from public.usage_requests
   where user_id = p_user_id
     and kind = 'text'
     and created_at >= (date_trunc('day', now() at time zone 'Asia/Manila')
                        at time zone 'Asia/Manila')
$$;

create or replace function public.images_used(p_user_id uuid)
returns integer
language sql stable set search_path = public, pg_temp as $$
  select count(*)::integer
    from public.usage_requests
   where user_id = p_user_id
     and kind = 'image'
     and status in ('reserved', 'in_flight', 'settled')
$$;

-- 6. Isang billable request kada account ---------------------------------
insert into public.platform_settings (key, value) values
  ('max_concurrent_requests', '1'::jsonb)
on conflict (key) do update set value = '1'::jsonb;

-- 7. Grants --------------------------------------------------------------
revoke all on function public.effective_plan(uuid) from public, anon, authenticated;
revoke all on function public.chat_requests_today(uuid) from public, anon, authenticated;
revoke all on function public.images_used(uuid) from public, anon, authenticated;
revoke all on function public.my_plan() from public, anon;
grant execute on function public.effective_plan(uuid) to service_role;
grant execute on function public.chat_requests_today(uuid) to service_role;
grant execute on function public.images_used(uuid) to service_role;
grant execute on function public.my_plan() to authenticated, service_role;
grant execute on function public.plan_flags(text) to authenticated, service_role;

-- ==========================================================================
-- 0034_student_ai_accounting.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0034 — Student AI: accounting hardening
--
-- Apat na bagay:
--   1. Ang totoong gastos (USD mula sa provider) ang sinusuri, hindi tantiya.
--   2. Kapag lumampas ang gastos sa hold, may variance record at pause.
--   3. Kapag hindi tiyak ang usage, 'unknown' — hindi "libre".
--   4. Ang money RPCs ay service_role lang. Hindi pwedeng tawagan ng browser.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Mga bagong column -----------------------------------------------------
alter table public.usage_requests
  add column if not exists actual_usd_micros bigint,
  add column if not exists variance_units integer not null default 0,
  add column if not exists calls integer not null default 1,
  add column if not exists usage_source text not null default 'estimated';

alter table public.usage_requests
  drop constraint if exists usage_requests_source_check;
alter table public.usage_requests
  add constraint usage_requests_source_check
  check (usage_source in ('provider_reported', 'estimated', 'unknown'));

-- 2. Trial grant para sa server ------------------------------------------
-- Kapareho ng claim_trial_credits(), pero tahasang p_user_id — kaya
-- service_role lang ang makakatawag at hindi ito umaasa sa auth.uid().
create or replace function public.grant_trial_for(p_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_campaign public.trial_campaigns%rowtype;
  v_plan public.plan_versions%rowtype;
  v_grant uuid;
  v_lot uuid;
  v_expires timestamptz;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  if exists (select 1 from public.trial_grants where user_id = p_user_id) then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;

  select * into v_campaign
  from public.trial_campaigns
  where active
  order by created_at
  limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_campaign');
  end if;

  if v_campaign.slots_used >= v_campaign.slots then
    return jsonb_build_object('ok', false, 'reason', 'campaign_full');
  end if;

  select * into v_plan
  from public.plan_versions
  where plan_code = 'trial'
  order by version desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_trial_plan');
  end if;

  v_expires := now() + make_interval(days => v_plan.ttl_days);

  insert into public.trial_grants (
    user_id, campaign_id, plan_version_id, expires_at, budget_hold_php_micros
  ) values (
    p_user_id, v_campaign.id, v_plan.id, v_expires, 0
  ) returning id into v_grant;

  insert into public.credit_lots (user_id, trial_grant_id, granted, expires_at)
  values (p_user_id, v_grant, v_plan.credits, v_expires)
  returning id into v_lot;

  insert into public.credit_entries (lot_id, kind, units, idempotency_key, reason)
  values (v_lot, 'grant', v_plan.credits, 'trial-grant:' || p_user_id, 'trial');

  update public.trial_campaigns
  set slots_used = slots_used + 1
  where id = v_campaign.id;

  return jsonb_build_object(
    'ok', true, 'credits', v_plan.credits, 'lot_id', v_lot, 'expires_at', v_expires
  );
end $$;

-- 3. Settlement gamit ang totoong USD cost --------------------------------
-- Ang provider ang nagsasabi ng gastos (hal. usage.cost ng OpenRouter).
-- Isang credit = PHP 0.10 ng budgeted na gastos.
create or replace function public.settle_credits_usd(
  p_usage_id uuid,
  p_usd_micros bigint,
  p_input_tokens integer,
  p_output_tokens integer,
  p_calls integer default 1,
  p_provider_request_id text default null,
  p_source text default 'provider_reported'
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_rate public.model_rates%rowtype;
  v_php_micros bigint;
  v_actual_credits integer;
  v_available integer;
  v_charged integer;
  v_variance integer := 0;
  v_period uuid;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', v_usage.status,
      'actual_units', v_usage.actual_units, 'actual_php_micros', v_usage.actual_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = v_usage.model_rate_id;

  v_php_micros := ceil(
    greatest(p_usd_micros, 0) * v_rate.usd_to_php * (1 + v_rate.buffer_ratio)
  )::bigint;

  v_actual_credits := public.credits_for_php(v_php_micros, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, 'settle');

  v_available := public.lot_available(v_usage.lot_id);
  v_charged := least(v_actual_credits, v_available);

  if v_actual_credits > v_usage.reserved_units then
    v_variance := v_actual_credits - v_usage.reserved_units;
  end if;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'consume', -v_charged, v_usage.id,
          'consume:' || v_usage.id,
          case when v_variance > 0 then 'settle:variance' else 'settle' end);

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'settled',
      actual_units = v_charged,
      actual_php_micros = v_php_micros,
      actual_usd_micros = greatest(p_usd_micros, 0),
      variance_units = v_variance,
      calls = greatest(p_calls, 1),
      usage_source = p_source,
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  -- Lumampas sa hold: i-record at i-pause ang AI hanggang may mag-review.
  if v_variance > 0 then
    insert into public.audit_events (actor, action, target, after_data)
    values (v_usage.user_id, 'credit_variance', p_usage_id::text,
            jsonb_build_object(
              'reserved_units', v_usage.reserved_units,
              'actual_units', v_actual_credits,
              'variance_units', v_variance,
              'actual_usd_micros', p_usd_micros,
              'provider_request_id', p_provider_request_id
            ));
    insert into public.platform_settings (key, value)
    values ('ai_paused', 'true'::jsonb)
    on conflict (key) do update set value = 'true'::jsonb;
  end if;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units,
    'actual_units', v_charged,
    'actual_php_micros', v_php_micros,
    'variance_units', v_variance
  );
end $$;

-- 4. Kapag hindi tiyak ang usage -----------------------------------------
-- Hindi ibinabalik ang hold at hindi ito itinuturing na libre. Mananatiling
-- 'unknown' hanggang may mag-reconcile, at ang buong cap ang binibilang sa
-- budget para hindi makalusot ang gastos.
create or replace function public.mark_usage_unknown(
  p_usage_id uuid,
  p_reason text default 'usage_unavailable'
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_period uuid;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object('ok', true, 'replay', true, 'status', v_usage.status);
  end if;

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'unknown',
      usage_source = 'unknown',
      actual_php_micros = v_usage.cap_php_micros,
      updated_at = now()
  where id = p_usage_id;

  insert into public.audit_events (actor, action, target, after_data)
  values (v_usage.user_id, 'usage_unknown', p_usage_id::text,
          jsonb_build_object('reason', left(coalesce(p_reason, 'unknown'), 120),
                             'cap_php_micros', v_usage.cap_php_micros));

  return jsonb_build_object('ok', true, 'status', 'unknown',
                            'pending_units', v_usage.reserved_units);
end $$;

-- 5. OpenRouter rate card -------------------------------------------------
-- PANSAMANTALA ang mga numero. Ang settlement ay gumagamit ng totoong
-- usage.cost mula sa OpenRouter, kaya ang rate na ito ay para lang sa laki
-- ng hold. Palitan pagkatapos i-verify sa invoice.
insert into public.model_rates (
  provider, model, version, kind,
  input_usd_per_mtok, output_usd_per_mtok, image_usd_max,
  max_output_tokens, usd_to_php, buffer_ratio, php_per_credit_micros
) values
  ('openrouter', 'deepseek/deepseek-v4.1-flash-1017', 1, 'text',
   0.026, 0.26, null, 8192, 60, 0.25, 100000)
on conflict (provider, model, version) do nothing;

-- 6. Access: money RPCs para sa server lang ------------------------------
revoke all on function public.reserve_credits(uuid, uuid, integer, integer, text)
  from public, anon, authenticated;
revoke all on function public.settle_credits(uuid, integer, integer, text)
  from public, anon, authenticated;
revoke all on function public.release_credits(uuid, text)
  from public, anon, authenticated;
revoke all on function public.reserve_image_credits(uuid, uuid, integer, text)
  from public, anon, authenticated;
revoke all on function public.reserve_hold(uuid, uuid, bigint, text, text)
  from public, anon, authenticated;
revoke all on function public.claim_trial_credits()
  from public, anon, authenticated;
revoke all on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text)
  from public, anon, authenticated;
revoke all on function public.mark_usage_unknown(uuid, text)
  from public, anon, authenticated;
revoke all on function public.grant_trial_for(uuid)
  from public, anon, authenticated;

grant execute on function public.reserve_credits(uuid, uuid, integer, integer, text) to service_role;
grant execute on function public.settle_credits(uuid, integer, integer, text) to service_role;
grant execute on function public.release_credits(uuid, text) to service_role;
grant execute on function public.reserve_image_credits(uuid, uuid, integer, text) to service_role;
grant execute on function public.reserve_hold(uuid, uuid, bigint, text, text) to service_role;
grant execute on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text) to service_role;
grant execute on function public.mark_usage_unknown(uuid, text) to service_role;
grant execute on function public.grant_trial_for(uuid) to service_role;

-- ==========================================================================
-- 0035_student_ai_gooddollar.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0035 — Student AI: GoodDollar sa bagong schema
--
-- Nasa payment_orders, plan_versions, crypto_quotes at subscriptions na ang
-- order. Hindi na ginagamit ang gooddollar_payment_* (legacy). Nananatili ang
-- mga lumang table para sa historical records — hindi binubura.
--
-- NAKA-DISABLE. Wala pang secure na paraan para i-attribute ang isang
-- transfer sa isang order: kailangan ng natatanging deposit address kada
-- order, at wala tayong custody o address-generation service. Kapag shared
-- receiver + parehong halaga lang ang gagamitin, hindi malalaman kung kanino
-- ang bayad. Kaya hindi ito pinapagana at hindi ito ginagaya.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Settings -------------------------------------------------------------
insert into public.platform_settings (key, value) values
  ('gooddollar_enabled', 'false'::jsonb),
  ('gooddollar_receiver', '{
     "network": "celo",
     "chain_id": 42220,
     "token": "G$",
     "token_contract": "0x62B8B11039FcfE5aB0C56E743bC417D4a469483",
     "token_decimals": 18,
     "address": null
   }'::jsonb),
  ('gooddollar_php_per_token', 'null'::jsonb),
  ('gooddollar_deposit_address_source', 'null'::jsonb)
on conflict (key) do nothing;

-- 2. Order + quote --------------------------------------------------------
create or replace function public.create_gooddollar_order(p_plan_code text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_enabled boolean;
  v_plan public.plan_versions%rowtype;
  v_receiver jsonb;
  v_rate numeric;
  v_address text;
  v_amount_atomic numeric(78, 0);
  v_quote uuid;
  v_order uuid;
  v_expires timestamptz := now() + interval '10 minutes';
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select coalesce((value #>> '{}')::boolean, false) into v_enabled
  from public.platform_settings where key = 'gooddollar_enabled';

  if not coalesce(v_enabled, false) then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  select * into v_plan
  from public.plan_versions
  where plan_code = p_plan_code and plan_code <> 'trial'
  order by version desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_plan');
  end if;

  select value into v_receiver
  from public.platform_settings where key = 'gooddollar_receiver';

  select (value #>> '{}')::numeric into v_rate
  from public.platform_settings where key = 'gooddollar_php_per_token';

  select value #>> '{}' into v_address
  from public.platform_settings where key = 'gooddollar_deposit_address_source';

  -- Walang quote o walang natatanging address: huwag magkunwari.
  if v_rate is null or v_rate <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_quote_source');
  end if;
  if v_address is null or length(trim(v_address)) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_deposit_address');
  end if;

  -- PHP centavos -> token, atomic units
  v_amount_atomic := ceil(
    (v_plan.price_php_centavos / 100.0) / v_rate
    * power(10, coalesce((v_receiver ->> 'token_decimals')::integer, 18))
  )::numeric(78, 0);

  insert into public.crypto_quotes (
    chain_id, token_contract, token_decimals, deposit_address,
    amount_atomic, rate_snapshot, source, start_block, expires_at
  ) values (
    coalesce((v_receiver ->> 'chain_id')::integer, 42220),
    coalesce(v_receiver ->> 'token_contract', ''),
    coalesce((v_receiver ->> 'token_decimals')::integer, 18),
    v_address,
    v_amount_atomic,
    jsonb_build_object('php_per_token', v_rate, 'plan_code', v_plan.plan_code,
                       'plan_version', v_plan.version),
    'platform_setting',
    0,
    v_expires
  ) returning id into v_quote;

  insert into public.payment_orders (
    user_id, plan_version_id, method, status, amount_php_centavos,
    receiver_snapshot, quote_id, expires_at
  ) values (
    v_user, v_plan.id, 'gooddollar', 'awaiting_transfer', v_plan.price_php_centavos,
    v_receiver, v_quote, v_expires
  ) returning id into v_order;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order,
    'quote_id', v_quote,
    'plan_code', v_plan.plan_code,
    'price_php_centavos', v_plan.price_php_centavos,
    'credits', v_plan.credits,
    'receiver', v_receiver,
    'amount_atomic', v_amount_atomic::text,
    'expires_at', v_expires
  );
end $$;

revoke all on function public.create_gooddollar_order(text) from public, anon;
grant execute on function public.create_gooddollar_order(text) to authenticated, service_role;

-- ==========================================================================
-- 0036_student_ai_finance_v2.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0036 — Student AI: mas detalyadong finance summary
--
-- Kapareho ng 0031 pero may hiwalay na:
--   * kita kada plan at kada paraan ng bayad
--   * totoong gastos sa provider (USD) kumpara sa hold na budget
--   * token usage (input/output/reasoning)
--   * variance at naka-pending na request
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create or replace function public.finance_summary(p_days integer default 30)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(least(coalesce(p_days, 30), 365), 1));
  v_revenue_centavos bigint;
  v_activated integer;
  v_pending integer;
  v_declined integer;
  v_spend_micros bigint;
  v_reserved_micros bigint;
  v_credits_granted bigint;
  v_credits_consumed bigint;
  v_credits_released bigint;
  v_credits_outstanding bigint;
  v_active_subs integer;
  v_trials integer;
  v_failed_jobs integer;
  v_unknown integer;
  v_budget_limit bigint;
  v_budget_committed bigint;
  v_revenue_series jsonb;
  v_spend_series jsonb;
  v_by_plan jsonb;
  v_gcash_centavos bigint;
  v_gooddollar_centavos bigint;
  v_actual_usd_micros bigint;
  v_actual_php_micros bigint;
  v_calls bigint;
  v_variance_units bigint;
  v_variance_requests integer;
  v_paused boolean;
  v_trial_used integer;
  v_trial_slots integer;
begin
  if not public.is_admin() then
    raise exception 'finance_summary: admin only' using errcode = '42501';
  end if;

  select
    coalesce(sum(amount_php_centavos) filter (where status = 'activated'), 0),
    count(*) filter (where status = 'activated'),
    count(*) filter (where status = 'pending_review'),
    count(*) filter (where status = 'declined')
  into v_revenue_centavos, v_activated, v_pending, v_declined
  from public.payment_orders
  where created_at >= v_since;

  select
    coalesce(sum(amount_php_centavos) filter (where method = 'gcash'), 0),
    coalesce(sum(amount_php_centavos) filter (where method = 'gooddollar'), 0)
  into v_gcash_centavos, v_gooddollar_centavos
  from public.payment_orders
  where created_at >= v_since and status = 'activated';

  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.centavos desc), '[]'::jsonb)
  into v_by_plan
  from (
    select pv.plan_code,
           count(*)::bigint as orders,
           sum(po.amount_php_centavos)::bigint as centavos
      from public.payment_orders po
      join public.plan_versions pv on pv.id = po.plan_version_id
     where po.status = 'activated' and po.created_at >= v_since
     group by pv.plan_code
  ) t;

  select
    coalesce(sum(php_micros) filter (where kind = 'spend'), 0),
    coalesce(sum(php_micros) filter (where kind in ('reserve', 'release')), 0)
  into v_spend_micros, v_reserved_micros
  from public.budget_entries
  where created_at >= v_since;

  select
    coalesce(sum(units) filter (where kind = 'grant'), 0),
    coalesce(-sum(units) filter (where kind = 'consume'), 0),
    coalesce(sum(units) filter (where kind = 'release'), 0)
  into v_credits_granted, v_credits_consumed, v_credits_released
  from public.credit_entries
  where created_at >= v_since;

  select coalesce(sum(e.units), 0)
  into v_credits_outstanding
  from public.credit_lots l
  join public.credit_entries e on e.lot_id = l.id
  where l.expires_at > now();

  select count(*) into v_active_subs
  from public.subscriptions where status = 'active' and ends_at > now();

  select count(*) into v_trials
  from public.trial_grants where expires_at > now();

  select count(*) into v_failed_jobs
  from public.jobs where state in ('failed', 'dead');

  select count(*) into v_unknown
  from public.usage_requests where status = 'unknown';

  select
    coalesce(sum(actual_usd_micros), 0),
    coalesce(sum(actual_php_micros), 0),
    coalesce(sum(variance_units), 0),
    count(*) filter (where variance_units > 0)
  into v_actual_usd_micros, v_actual_php_micros, v_variance_units, v_variance_requests
  from public.usage_requests
  where created_at >= v_since and status = 'settled';

  select
    coalesce(sum(calls), 0)
  into v_calls
  from public.usage_requests
  where created_at >= v_since and status = 'settled';

  select coalesce((value #>> '{}')::boolean, false)
  into v_paused
  from public.platform_settings where key = 'ai_paused';

  select coalesce(sum(slots_used), 0), coalesce(sum(slots), 0)
  into v_trial_used, v_trial_slots
  from public.trial_campaigns where active;

  select p.limit_php_micros, coalesce(sum(e.php_micros), 0)
  into v_budget_limit, v_budget_committed
  from public.budget_periods p
  left join public.budget_entries e on e.period_id = p.id
  where p.scope = 'global'
    and now() between p.period_start and p.period_end
  group by p.id, p.limit_php_micros
  order by p.period_start desc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'value', value) order by day), '[]'::jsonb)
  into v_revenue_series
  from (
    select date_trunc('day', created_at) as day, sum(amount_php_centavos)::bigint as value
    from public.payment_orders
    where status = 'activated' and created_at >= v_since
    group by 1
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'value', value) order by day), '[]'::jsonb)
  into v_spend_series
  from (
    select date_trunc('day', created_at) as day, sum(php_micros)::bigint as value
    from public.budget_entries
    where kind = 'spend' and created_at >= v_since
    group by 1
  ) t;

  return jsonb_build_object(
    'ok', true,
    'days', greatest(least(coalesce(p_days, 30), 365), 1),
    'revenue_centavos', v_revenue_centavos,
    'revenue_gcash_centavos', v_gcash_centavos,
    'revenue_gooddollar_centavos', v_gooddollar_centavos,
    'revenue_by_plan', v_by_plan,
    'spend_micros', v_spend_micros,
    'actual_php_micros', v_actual_php_micros,
    'actual_usd_micros', v_actual_usd_micros,
    'reserved_micros', v_reserved_micros,
    'margin_micros', v_revenue_centavos * 10000 - v_spend_micros,
    'margin_actual_micros', v_revenue_centavos * 10000 - v_actual_php_micros,
    'orders_activated', v_activated,
    'orders_pending', v_pending,
    'orders_declined', v_declined,
    'credits_granted', v_credits_granted,
    'credits_consumed', v_credits_consumed,
    'credits_released', v_credits_released,
    'credits_outstanding', v_credits_outstanding,
    'calls', v_calls,
    'variance_units', v_variance_units,
    'variance_requests', v_variance_requests,
    'ai_paused', coalesce(v_paused, false),
    'trial_slots_used', v_trial_used,
    'trial_slots', v_trial_slots,
    'active_subscriptions', v_active_subs,
    'active_trials', v_trials,
    'failed_jobs', v_failed_jobs,
    'unknown_usage', v_unknown,
    'budget_limit_micros', v_budget_limit,
    'budget_committed_micros', v_budget_committed,
    'revenue_series', v_revenue_series,
    'spend_series', v_spend_series
  );
end $$;

-- ==========================================================================
-- 0037_student_ai_openrouter_image_rate.sql
-- ==========================================================================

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

-- ==========================================================================
-- 0038_student_ai_groq_rate.sql
-- ==========================================================================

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

-- ==========================================================================
-- 0039_student_ai_token_usage.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0039 — Student AI: token usage sa ledger at AI usage summary
--
-- Ano ang nasa migration na ito:
--   1. Naka-store na ang input/output/reasoning tokens kada request, kaya
--      may totoong numero ang admin finance page (hindi lang tantiya).
--   2. Kasama ang reasoning tokens sa binabayarang output.
--   3. Bagong `ai_usage_summary(days)` para sa dashboard: estimated vs actual,
--      tokens, reserved/consumed/released credits, at obligations.
--
-- Idempotent: ligtas ulitin. Forward-only: walang ginalaw na lumang record.
-- ---------------------------------------------------------------------------

-- 1. Token columns ---------------------------------------------------------
alter table public.usage_requests
  add column if not exists input_tokens integer,
  add column if not exists output_tokens integer,
  add column if not exists reasoning_tokens integer not null default 0;

-- 2. Settlement na may token record ---------------------------------------
-- Bagong signature (may p_reasoning_tokens), kaya kailangang i-drop ang luma
-- para walang ambiguous na overload.
drop function if exists public.settle_credits(uuid, integer, integer, text);

create or replace function public.settle_credits(
  p_usage_id uuid,
  p_actual_input_tokens integer,
  p_actual_output_tokens integer,
  p_provider_request_id text default null,
  p_reasoning_tokens integer default 0
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_rate public.model_rates%rowtype;
  v_actual_cap bigint;
  v_actual_credits integer;
  v_available integer;
  v_charged integer;
  v_period uuid;
  v_variance boolean := false;
  v_output integer := greatest(p_actual_output_tokens, 0) + greatest(p_reasoning_tokens, 0);
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', v_usage.status,
      'actual_units', v_usage.actual_units, 'actual_php_micros', v_usage.actual_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = v_usage.model_rate_id;

  v_actual_cap := public.cost_php_micros(
    v_usage.model_rate_id,
    greatest(p_actual_input_tokens, 0),
    v_output
  );
  v_actual_credits := public.credits_for_php(v_actual_cap, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  -- Ibinalik ang buong hold, tapos sinisingil ang totoong gastos.
  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, 'settle');

  v_available := public.lot_available(v_usage.lot_id);
  v_charged := least(v_actual_credits, v_available);

  if v_charged < v_actual_credits then
    v_variance := true;
  end if;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'consume', -v_charged, v_usage.id,
          'consume:' || v_usage.id, case when v_variance then 'settle:variance' else 'settle' end);

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_actual_cap, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'settled',
      actual_units = v_charged,
      actual_php_micros = v_actual_cap,
      input_tokens = greatest(p_actual_input_tokens, 0),
      output_tokens = greatest(p_actual_output_tokens, 0),
      reasoning_tokens = greatest(p_reasoning_tokens, 0),
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units,
    'actual_units', v_charged,
    'actual_php_micros', v_actual_cap,
    'variance_units', greatest(v_actual_credits - v_usage.reserved_units, 0)
  );
end $$;

-- 3. USD settlement na may token record -----------------------------------
drop function if exists public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text);

create or replace function public.settle_credits_usd(
  p_usage_id uuid,
  p_usd_micros bigint,
  p_input_tokens integer,
  p_output_tokens integer,
  p_calls integer default 1,
  p_provider_request_id text default null,
  p_source text default 'provider_reported',
  p_reasoning_tokens integer default 0
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_usage public.usage_requests%rowtype;
  v_rate public.model_rates%rowtype;
  v_php_micros bigint;
  v_actual_credits integer;
  v_available integer;
  v_charged integer;
  v_variance integer := 0;
  v_period uuid;
begin
  select * into v_usage from public.usage_requests where id = p_usage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_request');
  end if;

  if v_usage.status in ('settled', 'released') then
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', v_usage.status,
      'actual_units', v_usage.actual_units, 'actual_php_micros', v_usage.actual_php_micros
    );
  end if;

  select * into v_rate from public.model_rates where id = v_usage.model_rate_id;

  v_php_micros := ceil(
    greatest(p_usd_micros, 0) * v_rate.usd_to_php * (1 + v_rate.buffer_ratio)
  )::bigint;

  v_actual_credits := public.credits_for_php(v_php_micros, v_rate.php_per_credit_micros);

  perform 1 from public.credit_lots where id = v_usage.lot_id for update;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'release', v_usage.reserved_units, v_usage.id,
          'release:' || v_usage.id, 'settle');

  v_available := public.lot_available(v_usage.lot_id);
  v_charged := least(v_actual_credits, v_available);

  if v_actual_credits > v_usage.reserved_units then
    v_variance := v_actual_credits - v_usage.reserved_units;
  end if;

  insert into public.credit_entries (lot_id, kind, units, request_id, idempotency_key, reason)
  values (v_usage.lot_id, 'consume', -v_charged, v_usage.id,
          'consume:' || v_usage.id,
          case when v_variance > 0 then 'settle:variance' else 'settle' end);

  v_period := public.ensure_budget_period('global');
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'release', -v_usage.cap_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;
  insert into public.budget_entries (period_id, kind, php_micros, request_id)
  values (v_period, 'spend', v_php_micros, v_usage.id)
  on conflict (request_id, kind) do nothing;

  update public.usage_requests
  set status = 'settled',
      actual_units = v_charged,
      actual_php_micros = v_php_micros,
      actual_usd_micros = greatest(p_usd_micros, 0),
      variance_units = v_variance,
      calls = greatest(p_calls, 1),
      usage_source = p_source,
      input_tokens = greatest(p_input_tokens, 0),
      output_tokens = greatest(p_output_tokens, 0),
      reasoning_tokens = greatest(p_reasoning_tokens, 0),
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      updated_at = now()
  where id = p_usage_id;

  -- Lumampas sa hold: i-record at i-pause ang AI hanggang may mag-review.
  if v_variance > 0 then
    insert into public.audit_events (actor, action, target, after_data)
    values (v_usage.user_id, 'credit_variance', p_usage_id::text,
            jsonb_build_object(
              'reserved_units', v_usage.reserved_units,
              'actual_units', v_actual_credits,
              'variance_units', v_variance,
              'actual_usd_micros', p_usd_micros,
              'provider_request_id', p_provider_request_id
            ));
    insert into public.platform_settings (key, value)
    values ('ai_paused', 'true'::jsonb)
    on conflict (key) do update set value = 'true'::jsonb;
  end if;

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'settled',
    'reserved_units', v_usage.reserved_units,
    'actual_units', v_charged,
    'actual_php_micros', v_php_micros,
    'variance_units', v_variance
  );
end $$;

-- 4. AI usage summary para sa admin --------------------------------------
-- Hiwalay sa finance_summary() para hindi ginalaw ang revenue numbers.
create or replace function public.ai_usage_summary(p_days integer default 30)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_since timestamptz;
  v_input bigint;
  v_output bigint;
  v_reasoning bigint;
  v_calls bigint;
  v_requests bigint;
  v_unknown bigint;
  v_estimated_php bigint;
  v_actual_php bigint;
  v_actual_usd bigint;
  v_reserved bigint;
  v_consumed bigint;
  v_released bigint;
  v_outstanding bigint;
  v_paused boolean;
begin
  if not public.is_admin() then
    raise exception 'ai_usage_summary: admin only' using errcode = '42501';
  end if;

  v_since := now() - make_interval(days => greatest(least(coalesce(p_days, 30), 365), 1));

  select
    coalesce(sum(coalesce(input_tokens, 0)), 0),
    coalesce(sum(coalesce(output_tokens, 0)), 0),
    coalesce(sum(reasoning_tokens), 0),
    coalesce(sum(calls), 0),
    count(*),
    count(*) filter (where usage_source = 'unknown'),
    coalesce(sum(cap_php_micros) filter (where status = 'settled'), 0),
    coalesce(sum(actual_php_micros) filter (where status = 'settled'), 0),
    coalesce(sum(actual_usd_micros) filter (where status = 'settled'), 0)
  into v_input, v_output, v_reasoning, v_calls, v_requests, v_unknown,
       v_estimated_php, v_actual_php, v_actual_usd
  from public.usage_requests
  where created_at >= v_since;

  select
    coalesce(sum(reserved_units) filter (where status in ('reserved', 'in_flight')), 0),
    coalesce(sum(actual_units) filter (where status = 'settled'), 0),
    coalesce(sum(reserved_units) filter (where status = 'released'), 0)
  into v_reserved, v_consumed, v_released
  from public.usage_requests
  where created_at >= v_since;

  select coalesce(sum(public.lot_available(id)), 0)
  into v_outstanding
  from public.credit_lots
  where expires_at > now();

  select coalesce((value)::text::boolean, false) into v_paused
  from public.platform_settings where key = 'ai_paused';

  return jsonb_build_object(
    'ok', true,
    'days', greatest(least(coalesce(p_days, 30), 365), 1),
    'requests', v_requests,
    'calls', v_calls,
    'input_tokens', v_input,
    'output_tokens', v_output,
    'reasoning_tokens', v_reasoning,
    'unknown_usage', v_unknown,
    'estimated_php_micros', v_estimated_php,
    'actual_php_micros', v_actual_php,
    'actual_usd_micros', v_actual_usd,
    'reserved_credits', v_reserved,
    'consumed_credits', v_consumed,
    'released_credits', v_released,
    'outstanding_credits', v_outstanding,
    'ai_paused', coalesce(v_paused, false)
  );
end $$;

-- 5. Grants ---------------------------------------------------------------
revoke all on function public.settle_credits(uuid, integer, integer, text, integer)
  from public, anon, authenticated;
revoke all on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text, integer)
  from public, anon, authenticated;
revoke all on function public.ai_usage_summary(integer) from public, anon, authenticated;

grant execute on function public.settle_credits(uuid, integer, integer, text, integer) to service_role;
grant execute on function public.settle_credits_usd(uuid, bigint, integer, integer, integer, text, text, integer) to service_role;
grant execute on function public.ai_usage_summary(integer) to authenticated, service_role;

-- ==========================================================================
-- 0040_student_ai_verified_rates.sql
-- ==========================================================================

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

-- ==========================================================================
-- 0041_student_ai_uniform_limits.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0041 — Student AI: pareho ang kakayahan ng lahat ng plan
--
-- Bakit: ang credits ang tunay na hangganan ng gastos. Ang bawat request ay
-- nagre-reserve muna ng credits bago tawagin ang provider, at bumabalik ang
-- sobra. Kaya hindi na kailangang putulin ang sagot ng trial sa 512 tokens
-- para mapigilan ang gastos — 30 credits pa rin ang maximum na magagastos ng
-- isang trial account, gaano man kahaba ang isang sagot.
--
-- Bagong allowance (version 3, pareho sa trial, basic at plus):
--   max_chars        32,000   (~8,000 tokens ng input)
--   max_input_tokens 32,768
--   max_output_tokens 4,096   (~3,000 salita — kasya ang isang buong report)
--   report           true     (headings, lists at tables)
--
-- Hindi binago: presyo, credits at ttl_days — ang binili ng user ay ganoon
-- pa rin. Pro lang ang may 8,192 output at reasoning, dahil ang mahabang
-- reasoning ay kumakain ng output budget at ng 60s na route limit.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

with next_versions as (
  select plan_code, coalesce(max(version), 0) + 1 as version
    from public.plan_versions
   group by plan_code
)
insert into public.plan_versions (
  plan_code, version, price_php_centavos, credits, ttl_days, feature_flags
)
select v.plan_code, nv.version, v.price_php_centavos, v.credits, v.ttl_days, v.feature_flags
  from (values
    ('trial',     0,   30,  7, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 4096,
       "daily_chat_limit": 10, "images_per_period": 1,
       "image_quality": "standard", "models": ["basic"],
       "pdf": false, "report": true, "reasoning": false
     }'::jsonb),
    ('basic',  4900,  150, 30, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 4096,
       "daily_chat_limit": null, "images_per_period": null,
       "image_quality": "standard", "models": ["basic"],
       "pdf": false, "report": true, "reasoning": false
     }'::jsonb),
    ('plus',   9900,  300, 30, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 4096,
       "daily_chat_limit": null, "images_per_period": null,
       "image_quality": "standard", "models": ["basic", "advanced"],
       "pdf": true, "report": true, "reasoning": false
     }'::jsonb),
    ('pro',   39900, 1200, 30, '{
       "max_chars": 32000, "max_input_tokens": 32768, "max_output_tokens": 8192,
       "daily_chat_limit": null, "images_per_period": null,
       "image_quality": "hd", "models": ["basic", "advanced", "reasoning"],
       "pdf": true, "report": true, "reasoning": true
     }'::jsonb)
  ) as v(plan_code, price_php_centavos, credits, ttl_days, feature_flags)
  join next_versions nv on nv.plan_code = v.plan_code
 -- Kung may version nang eksaktong ganoon, huwag nang magdagdag. Kung wala
 -- ito, bawat run ay nagdadagdag ng version at pumapalo sa 4, 5, 6, 7...
 where not exists (
   select 1 from public.plan_versions existing
    where existing.plan_code = v.plan_code
      and existing.price_php_centavos = v.price_php_centavos
      and existing.credits = v.credits
      and existing.ttl_days = v.ttl_days
      and existing.feature_flags = v.feature_flags
 )
on conflict (plan_code, version) do nothing;

-- ==========================================================================
-- 0042_student_ai_stale_reservations.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0042 — Student AI: linisin ang naiwang reservation
--
-- Sakit: `reserve_hold` ay binibilang ang lahat ng `reserved` at `in_flight`
-- na row, walang edad. Kapag pinatay ng platform ang function (60s timeout,
-- client disconnect, deploy) bago makarating sa `catch`, hindi na
-- naipapadala ang `release_credits`. Nananatili ang row sa `reserved` —
-- at dahil 1 ang `max_concurrent_requests`, permanenteng naka-block ang
-- account: "wait for your other answer to finish first" kahit walang
-- tumatakbo.
--
-- Hindi ito pwedeng ayusin ng catch block: patay na ang process bago ito
-- tumakbo. Kaya kailangan ng reaper na tumatakbo sa simula ng susunod na
-- request. Walang cron na kailangan.
--
-- 10 minuto ang default: mas mahaba sa 60s na `maxDuration`, kaya hindi ito
-- makikialam sa totoong tumatakbo pang request.
--
-- Trade-off: kapag 10 minuto nang naka-stuck ang isang reservation, hindi na
-- natin alam kung na-charge ng provider. Pinipili nating ibalik ang credits
-- at i-unblock ang user — mas maliit ang mawawala kaysa sa isang paying user
-- na permanenteng naka-lock out. Naka-record ang `reason = 'stale_reservation'`
-- sa `credit_entries` para makita ito ng admin.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create or replace function public.reap_stale_reservations(
  p_user_id uuid,
  p_older_than interval default '10 minutes'
) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  if p_user_id is null then
    return 0;
  end if;

  for v_id in
    select id
      from public.usage_requests
     where user_id = p_user_id
       and status = 'reserved'
       and created_at < now() - p_older_than
     order by created_at
     for update skip locked
  loop
    perform public.release_credits(v_id, 'stale_reservation');
    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

revoke all on function public.reap_stale_reservations(uuid, interval)
  from public, anon, authenticated;
grant execute on function public.reap_stale_reservations(uuid, interval)
  to service_role;

-- ==========================================================================
-- 0043_student_ai_conversations.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0043 — Mga usapan (conversation list)
--
-- Isang flat na history lang dati: lahat ng mensahe ng user ay magkadikit, at
-- walang paraan para magsimula ng bagong usapan. Dito nagiging thread ang chat.
--
-- Bagong table: `chat_conversations` (isa kada usapan).
-- Bagong column: `chat_messages.conversation_id`.
--
-- Ang lumang mensahe ay hindi binubura: binubuo sila sa isang usapan na
-- pinangalanang "Mga dating usapan", para may makita pa rin ang user.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Bagong chat'
    check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_conversations_user_updated_idx
  on public.chat_conversations (user_id, updated_at desc);

alter table public.chat_conversations enable row level security;

drop policy if exists "conversations_select_own" on public.chat_conversations;
create policy "conversations_select_own" on public.chat_conversations
  for select using (auth.uid() = user_id);

drop policy if exists "conversations_insert_own" on public.chat_conversations;
create policy "conversations_insert_own" on public.chat_conversations
  for insert with check (auth.uid() = user_id);

drop policy if exists "conversations_update_own" on public.chat_conversations;
create policy "conversations_update_own" on public.chat_conversations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "conversations_delete_own" on public.chat_conversations;
create policy "conversations_delete_own" on public.chat_conversations
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.chat_conversations to authenticated;
grant all on public.chat_conversations to service_role;

-- ---------------------------------------------------------------------------
-- Mga mensahe: isang usapan kada thread
-- ---------------------------------------------------------------------------

alter table public.chat_messages
  add column if not exists conversation_id uuid
    references public.chat_conversations (id) on delete cascade;

create index if not exists chat_messages_conversation_idx
  on public.chat_messages (conversation_id, created_at);

-- Ang dating policy ay tumitingin lang sa `user_id`. Kung hindi i-check ang
-- usapan, pwedeng magsulat ang isang user sa thread ng iba.
drop policy if exists "chat_insert_own" on public.chat_messages;
create policy "chat_insert_own" on public.chat_messages
  for insert with check (
    auth.uid() = user_id
    and (
      conversation_id is null
      or exists (
        select 1 from public.chat_conversations c
         where c.id = conversation_id and c.user_id = auth.uid()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Backfill: isang usapan para sa mga dating mensahe
-- ---------------------------------------------------------------------------

insert into public.chat_conversations (user_id, title, created_at, updated_at)
select m.user_id,
       'Mga dating usapan',
       min(m.created_at),
       max(m.created_at)
  from public.chat_messages m
 where m.conversation_id is null
   and not exists (
     select 1 from public.chat_conversations c where c.user_id = m.user_id
   )
 group by m.user_id;

update public.chat_messages m
   set conversation_id = c.id
  from public.chat_conversations c
 where m.conversation_id is null
   and c.user_id = m.user_id
   and c.title = 'Mga dating usapan';

-- ---------------------------------------------------------------------------
-- Kapag may bagong mensahe, umuusog ang usapan sa itaas ng listahan
-- ---------------------------------------------------------------------------

create or replace function public.touch_conversation()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.conversation_id is not null then
    update public.chat_conversations
       set updated_at = now()
     where id = new.conversation_id;
  end if;
  return new;
end $$;

drop trigger if exists chat_messages_touch_conversation on public.chat_messages;
create trigger chat_messages_touch_conversation
  after insert on public.chat_messages
  for each row execute function public.touch_conversation();

-- ==========================================================================
-- 0044_student_ai_documents.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0044 — PDF na kalakip sa usapan
--
-- Ang `pdf` flag ay nasa plan mula pa noong 0041, pero walang paraan para
-- magpasa ng PDF. Dito naka-store ang text na nakuha mula sa file, para
-- maipadala ito sa model sa bawat tanong ng usapan — at para mabura kasama ng
-- usapan o ng account.
--
-- Hindi naka-store ang PDF file mismo: text lang. Sapat ito para sa pagsagot
-- at hindi nagdadagdag ng malaking blob sa database.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid references public.chat_conversations (id) on delete cascade,
  filename text not null check (char_length(filename) between 1 and 200),
  pages integer not null default 0 check (pages >= 0),
  chars integer not null default 0 check (chars >= 0),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_documents_user_idx
  on public.chat_documents (user_id, created_at desc);

create index if not exists chat_documents_conversation_idx
  on public.chat_documents (conversation_id, created_at desc);

alter table public.chat_documents enable row level security;

drop policy if exists "documents_select_own" on public.chat_documents;
create policy "documents_select_own" on public.chat_documents
  for select using (auth.uid() = user_id);

drop policy if exists "documents_insert_own" on public.chat_documents;
create policy "documents_insert_own" on public.chat_documents
  for insert with check (
    auth.uid() = user_id
    and (
      conversation_id is null
      or exists (
        select 1 from public.chat_conversations c
         where c.id = conversation_id and c.user_id = auth.uid()
      )
    )
  );

drop policy if exists "documents_update_own" on public.chat_documents;
create policy "documents_update_own" on public.chat_documents
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and (
      conversation_id is null
      or exists (
        select 1 from public.chat_conversations c
         where c.id = conversation_id and c.user_id = auth.uid()
      )
    )
  );

drop policy if exists "documents_delete_own" on public.chat_documents;
create policy "documents_delete_own" on public.chat_documents
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.chat_documents to authenticated;
grant all on public.chat_documents to service_role;

-- ==========================================================================
-- 0045_student_ai_trial_no_daily_limit.sql
-- ==========================================================================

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
  -- Kung may version nang walang daily cap, tapos na ito. Kung wala ang
  -- check na ito, bawat run ay nagdadagdag ng bagong version.
  and not exists (
    select 1 from public.plan_versions existing
     where existing.plan_code = pv.plan_code
       and existing.price_php_centavos = pv.price_php_centavos
       and existing.credits = pv.credits
       and existing.ttl_days = pv.ttl_days
       and existing.feature_flags = pv.feature_flags - 'daily_chat_limit'
  )
on conflict (plan_code, version) do nothing;

-- ==========================================================================
-- 0046_student_ai_files_for_all_plans.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0046 — Student AI: file analysis sa lahat ng plan
--
-- Nasa `pdf` flag ang pahintulot sa kalakip na file. Noong 0041, Plus at Pro
-- lang ang may true. Ang estudyanteng libre ay may 30 credits — sapat iyon
-- para subukan ang isang screenshot ng homework, at iyon ang pinakamalaking
-- dahilan kung bakit siya mag-a-upgrade.
--
-- Walang binago sa presyo, credits o ttl_days: bagong version lang na may
-- `pdf: true`. Immutable ang lumang version dahil iyon ang binili ng mga
-- existing na subscriber.
--
-- Idempotent: kapag may version nang ganoon, walang idinadagdag.
-- ---------------------------------------------------------------------------

with latest as (
  select pv.*
    from public.plan_versions pv
   where pv.version = (
     select max(version) from public.plan_versions x where x.plan_code = pv.plan_code
   )
),
next_versions as (
  select plan_code, coalesce(max(version), 0) + 1 as version
    from public.plan_versions
   group by plan_code
)
insert into public.plan_versions (
  plan_code, version, price_php_centavos, credits, ttl_days, feature_flags
)
select latest.plan_code,
       nv.version,
       latest.price_php_centavos,
       latest.credits,
       latest.ttl_days,
       latest.feature_flags || '{"pdf": true}'::jsonb
  from latest
  join next_versions nv on nv.plan_code = latest.plan_code
 where latest.feature_flags->>'pdf' is distinct from 'true'
   and not exists (
     select 1 from public.plan_versions existing
      where existing.plan_code = latest.plan_code
        and existing.price_php_centavos = latest.price_php_centavos
        and existing.credits = latest.credits
        and existing.ttl_days = latest.ttl_days
        and existing.feature_flags = latest.feature_flags || '{"pdf": true}'::jsonb
   )
on conflict (plan_code, version) do nothing;

-- ==========================================================================
-- 0047_student_ai_document_chunks.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0047 — Hinahati ang file para mabasa ang buo
--
-- Noong 0044, buong text ng PDF ang ipinapadala sa bawat tanong, kaya ang
-- 60-pahinang file ay pinuputol sa unang 24k tokens at hindi na nakikita ang
-- natitira. Dito naka-store ang text sa maliliit na piraso na may tandang
-- pahina, para sa bawat tanong ay ang kaugnay na pahina lang ang ipadala.
--
-- Walang bayad ang bawat chunk: lokal na keyword scoring lang, walang
-- embeddings at walang dagdag na provider call. Bumaba pa ang gastos dahil
-- hindi na nagpapadala ng walang kaugnay na pahina.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.chat_documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  idx integer not null check (idx >= 0),
  page_from integer not null default 0 check (page_from >= 0),
  page_to integer not null default 0 check (page_to >= 0),
  content text not null check (char_length(content) > 0),
  tokens integer not null default 0 check (tokens >= 0),
  created_at timestamptz not null default now(),
  unique (document_id, idx)
);

create index if not exists chat_document_chunks_document_idx
  on public.chat_document_chunks (document_id, idx);

alter table public.chat_document_chunks enable row level security;

drop policy if exists "document_chunks_select_own" on public.chat_document_chunks;
create policy "document_chunks_select_own" on public.chat_document_chunks
  for select using (auth.uid() = user_id);

drop policy if exists "document_chunks_insert_own" on public.chat_document_chunks;
create policy "document_chunks_insert_own" on public.chat_document_chunks
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.chat_documents d
       where d.id = document_id and d.user_id = auth.uid()
    )
  );

drop policy if exists "document_chunks_delete_own" on public.chat_document_chunks;
create policy "document_chunks_delete_own" on public.chat_document_chunks
  for delete using (auth.uid() = user_id);

grant select, insert, delete on public.chat_document_chunks to authenticated;
grant all on public.chat_document_chunks to service_role;

-- ==========================================================================
-- 0048_student_ai_bigger_context.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0048 — Mas malaking input at output
--
-- Ang 32,768 input ay hindi kailanman nagamit: 24,000 ang provider budget, at
-- iyon ang nananaig. Itinaas ang dalawa para magamit talaga ang 64,000.
--
-- Ang output ay dating 4,096 sa Trial/Basic/Plus at 8,192 sa Pro. Pareho na
-- ngayong 8,192 — iyon ang na-verify na hangganan ng modelo at ng rate row
-- (`model_rates.max_output_tokens`), kaya hindi ito lumalampas sa sinusuportahan.
--
-- Ang `max_chars` ay hindi ginagalaw: 32,000 characters (~10,000 tokens) ang
-- mensahe ng user, sapat na para sa isang tanong.
--
-- Immutable ang plan_versions, kaya bagong version ang isinusulat. Idempotent:
-- kapag may version nang eksaktong ganoon, walang idinadagdag.
-- ---------------------------------------------------------------------------

with latest as (
  select pv.*
    from public.plan_versions pv
   where pv.version = (
     select max(version) from public.plan_versions x where x.plan_code = pv.plan_code
   )
),
next_versions as (
  select plan_code, coalesce(max(version), 0) + 1 as version
    from public.plan_versions
   group by plan_code
),
wanted as (
  select latest.*,
         latest.feature_flags
           || jsonb_build_object('max_input_tokens', 65536, 'max_output_tokens', 8192) as new_flags
    from latest
)
insert into public.plan_versions (
  plan_code, version, price_php_centavos, credits, ttl_days, feature_flags
)
select w.plan_code, nv.version, w.price_php_centavos, w.credits, w.ttl_days, w.new_flags
  from wanted w
  join next_versions nv on nv.plan_code = w.plan_code
 where w.feature_flags is distinct from w.new_flags
   and not exists (
     select 1 from public.plan_versions existing
      where existing.plan_code = w.plan_code
        and existing.price_php_centavos = w.price_php_centavos
        and existing.credits = w.credits
        and existing.ttl_days = w.ttl_days
        and existing.feature_flags = w.new_flags
   )
on conflict (plan_code, version) do nothing;

-- ==========================================================================
-- 0049_student_ai_chunk_notes.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0049 — Buong file, hindi lang ang kaugnay na pahina
--
-- Ang chunking (0047) ay pumipili ng kaugnay na pahina kada tanong. Iyon ang
-- tama para sa "ano ang nasa Kabanata 8?", pero mali para sa "ibuod ang buong
-- thesis" — hindi kayang ipadala ang 200 pahina sa isang tanong.
--
-- Dito naka-store ang isang maikling note kada chunk. Kapag kumpleto na ang
-- lahat ng note, ang buong file ay ~120 tokens kada chunk — kasya sa budget,
-- at ang bawat susunod na tanong ay may buong saklaw.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

alter table public.chat_document_chunks
  add column if not exists note text,
  add column if not exists noted_at timestamptz;

-- Ang paghahanap ng natitirang chunk ay laging "wala pang note".
create index if not exists chat_document_chunks_pending_idx
  on public.chat_document_chunks (document_id, idx)
  where note is null;

-- ==========================================================================
-- 0050_student_ai_ocr_rate.sql
-- ==========================================================================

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

-- ==========================================================================
-- 0051_student_ai_groq_vision_model.sql
-- ==========================================================================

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

-- ==========================================================================
-- 0052_student_ai_antseed_rates.sql
-- ==========================================================================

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

-- ==========================================================================
-- 0053_student_ai_pinned_conversations.sql
-- ==========================================================================

-- Pin: ang mga usapang palaging binabalikan ay nananatili sa taas, kahit
-- matabunan na sila ng mas bagong usapan.
alter table public.chat_conversations
  add column if not exists pinned boolean not null default false;

create index if not exists chat_conversations_pinned_idx
  on public.chat_conversations (user_id, pinned desc, updated_at desc);

-- ==========================================================================
-- 0054_student_ai_chat_image_storage.sql
-- ==========================================================================

-- ---------------------------------------------------------------------------
-- 0054 — Store original chat images privately for direct multimodal requests.
-- Existing image documents remain readable through their OCR text because both
-- image columns are nullable. The service-role API is the only storage client.
-- Idempotent: safe to re-run.
-- ---------------------------------------------------------------------------

alter table public.chat_documents
  add column if not exists image_path text;

alter table public.chat_documents
  add column if not exists image_mime text;

alter table public.chat_documents
  drop constraint if exists chat_documents_image_mime_check;
alter table public.chat_documents
  add constraint chat_documents_image_mime_check
  check (image_mime is null or image_mime in ('image/jpeg', 'image/png', 'image/webp', 'image/gif'));

alter table public.chat_documents
  drop constraint if exists chat_documents_image_pair_check;
alter table public.chat_documents
  add constraint chat_documents_image_pair_check
  check ((image_path is null) = (image_mime is null));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = 4194304,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
