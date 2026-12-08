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
