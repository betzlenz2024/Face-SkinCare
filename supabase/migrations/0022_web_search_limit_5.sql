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
