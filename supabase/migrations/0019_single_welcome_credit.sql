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
