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
