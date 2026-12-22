-- ---------------------------------------------------------------------------
-- 0042 — Student AI: linisin ang naiwang reservation
--
-- Sakit: `reserve_hold` ay binibilang ang lahat ng `reserved` at `in_flight`
-- na row, walang edad. Kapag pinatay ng platform ang function (60s timeout,
-- client disconnect, deploy) bago makarating sa `catch`, hindi na
-- naipapadala ang `release_credits`. Nananatili ang row sa `reserved` —
-- at dahil 1 ang `max_concurrent_requests`, permanenteng naka-block ang
-- account: "wait for your other answer to finish first" kahit walang
-- tumatakbo.
--
-- Hindi ito pwedeng ayusin ng catch block: patay na ang process bago ito
-- tumakbo. Kaya kailangan ng reaper na tumatakbo sa simula ng susunod na
-- request. Walang cron na kailangan.
--
-- 10 minuto ang default: mas mahaba sa 60s na `maxDuration`, kaya hindi ito
-- makikialam sa totoong tumatakbo pang request.
--
-- Trade-off: kapag 10 minuto nang naka-stuck ang isang reservation, hindi na
-- natin alam kung na-charge ng provider. Pinipili nating ibalik ang credits
-- at i-unblock ang user — mas maliit ang mawawala kaysa sa isang paying user
-- na permanenteng naka-lock out. Naka-record ang `reason = 'stale_reservation'`
-- sa `credit_entries` para makita ito ng admin.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create or replace function public.reap_stale_reservations(
  p_user_id uuid,
  p_older_than interval default '10 minutes'
) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  if p_user_id is null then
    return 0;
  end if;

  for v_id in
    select id
      from public.usage_requests
     where user_id = p_user_id
       and status = 'reserved'
       and created_at < now() - p_older_than
     order by created_at
     for update skip locked
  loop
    perform public.release_credits(v_id, 'stale_reservation');
    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

revoke all on function public.reap_stale_reservations(uuid, interval)
  from public, anon, authenticated;
grant execute on function public.reap_stale_reservations(uuid, interval)
  to service_role;
