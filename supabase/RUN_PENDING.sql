-- ============================================================================
--  RUN_PENDING.sql
--  Limang migration na hindi pa naipapatakbo sa Supabase.
-- ============================================================================
--
--  PAANO GAMITIN
--    1. Supabase Dashboard -> SQL Editor -> New query
--    2. I-paste ang BUONG file na ito
--    3. Run
--    4. Dapat lumabas: "Success. No rows returned"
--
--  Ligtas ulitin. Idempotent lahat (create or replace / if not exists /
--  drop policy if exists).
--
--  ANO ANG GINAGAWA
--    0019  welcome credit: 2 -> 1
--    0020  Isinasara ang butas sa profiles: dating kayang i-edit ng user ang
--          sariling scan_credits at i-reset ang welcome_credits_claimed.
--          Pagkatapos nito, apat na settings column lang ang kayang i-update.
--    0021  search_usage table + claim_web_search(): 3 web search kada araw.
--    0022  Itinaas ang search limit: 3 -> 5 kada araw. Function lang ang
--          pinapalitan; buhay pa rin ang table, policy, at grant ng 0021.
--    0023  Private scan-images bucket at owner-only upload/read/delete policies.
--
--  HINDI ITO ANG MIGRATION SOURCE. Generated ito mula sa:
--    supabase/migrations/0019_single_welcome_credit.sql
--    supabase/migrations/0020_profile_update_column_grants.sql
--    supabase/migrations/0021_web_search_usage.sql
--    supabase/migrations/0022_web_search_limit_5.sql
--    supabase/migrations/0023_openai_scan_images.sql
--  I-regenerate: npm run sql:pending
-- ============================================================================

-- ============================================================================
-- 0019 — welcome credit: 2 → 1
-- ============================================================================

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

-- ============================================================================
-- 0020 — profiles: column-level update grants
-- ============================================================================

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

grant update (full_name, skin_type, concerns, allergies)
  on public.profiles to authenticated;

-- ============================================================================
-- 0021 — search_usage + claim_web_search(): 3 kada araw
-- ============================================================================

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

-- ============================================================================
-- 0022 — search limit: 3 -> 5 kada araw
-- ============================================================================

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

-- ============================================================================
-- 0023 — private storage para sa OpenAI front photo
-- ============================================================================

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
