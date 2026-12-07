-- Wallet-authenticated Supabase users have no email or signup metadata by default.
-- Keep the required profiles.username non-null by generating a stable, user-specific
-- fallback when the existing username/email values are unavailable.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  profile_username text;
begin
  profile_username := coalesce(
    nullif(new.raw_user_meta_data ->> 'username', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'wallet_' || left(replace(new.id::text, '-', ''), 16)
  );

  insert into public.profiles (id, username, full_name, age_confirmed)
  values (
    new.id,
    profile_username,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce((new.raw_user_meta_data ->> 'age_confirmed')::boolean, false)
  );
  return new;
end;
$$;
