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
