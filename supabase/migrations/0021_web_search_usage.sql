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
