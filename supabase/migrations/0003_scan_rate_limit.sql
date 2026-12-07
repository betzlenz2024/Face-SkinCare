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
