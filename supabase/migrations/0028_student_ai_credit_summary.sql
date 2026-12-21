-- ---------------------------------------------------------------------------
-- 0028 — Student AI: credit_summary() para sa UI
--
-- Isang tawag lang ang kailangan ng UI: magkano ang natitira, kailan
-- mag-e-expire, at anong plan ang aktibo. Basahin lang — walang sinusulat.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create or replace function public.credit_summary()
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_available integer;
  v_expires timestamptz;
  v_plan_code text;
  v_plan_credits integer;
  v_is_trial boolean := false;
  v_ends timestamptz;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select coalesce(sum(e.units), 0)::integer, min(l.expires_at)
  into v_available, v_expires
  from public.credit_lots l
  left join public.credit_entries e on e.lot_id = l.id
  where l.user_id = v_user and l.expires_at > now();

  select pv.plan_code, pv.credits, s.ends_at
  into v_plan_code, v_plan_credits, v_ends
  from public.subscriptions s
  join public.plan_versions pv on pv.id = s.plan_version_id
  where s.user_id = v_user and s.status = 'active' and s.ends_at > now()
  order by s.ends_at desc
  limit 1;

  if v_plan_code is null then
    select pv.plan_code, pv.credits, t.expires_at
    into v_plan_code, v_plan_credits, v_ends
    from public.trial_grants t
    join public.plan_versions pv on pv.id = t.plan_version_id
    where t.user_id = v_user and t.expires_at > now()
    order by t.expires_at desc
    limit 1;

    v_is_trial := v_plan_code is not null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'available', coalesce(v_available, 0),
    'expires_at', v_expires,
    'plan_code', v_plan_code,
    'plan_credits', v_plan_credits,
    'plan_ends_at', v_ends,
    'is_trial', v_is_trial
  );
end $$;

revoke all on function public.credit_summary() from public, anon;
grant execute on function public.credit_summary() to authenticated, service_role;
