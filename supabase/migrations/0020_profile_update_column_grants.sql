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
