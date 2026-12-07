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
