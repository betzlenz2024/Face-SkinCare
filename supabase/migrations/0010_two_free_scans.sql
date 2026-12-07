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
