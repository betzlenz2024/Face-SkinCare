-- ---------------------------------------------------------------------------
-- 0029 — Student AI: GCash order, receipt, at approval
--
-- Isang order, isang activation. Ang ebidensya ay hindi pa bayad: kailangan
-- munang aprubahan ng admin, at ang approval ang gumagawa ng receipt,
-- allocation, subscription at credit lot — lahat sa isang transaction.
--
-- Ang presyo ay kinukuha sa plan_versions oras ng order at nakatago sa order.
-- Hindi ito kinukuwenta muli sa approval, kaya hindi kayang baguhin ng
-- browser o ng admin ang halaga.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Admin helper (kapareho ng 0008; siguraduhing nandiyan) --------------
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

-- 2. Receiver ng GCash ---------------------------------------------------
insert into public.platform_settings (key, value)
values (
  'gcash_receiver',
  '{"name":"Student AI","number":"0917 000 0000","note":"Ilagay ang reference number sa notes."}'::jsonb
)
on conflict (key) do nothing;

-- 3. Order ---------------------------------------------------------------
create or replace function public.create_gcash_order(p_plan_code text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_plan public.plan_versions%rowtype;
  v_receiver jsonb;
  v_existing public.payment_orders%rowtype;
  v_order public.payment_orders%rowtype;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select * into v_plan
  from public.plan_versions
  where plan_code = p_plan_code and plan_code <> 'trial'
  order by version desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown_plan');
  end if;

  -- Isang bukas na order kada plan: huwag magduplicate ng singil.
  select * into v_existing
  from public.payment_orders
  where user_id = v_user
    and method = 'gcash'
    and plan_version_id = v_plan.id
    and status in ('created', 'pending_review')
    and created_at > now() - interval '1 day'
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true, 'reused', true, 'order_id', v_existing.id,
      'amount_php_centavos', v_existing.amount_php_centavos,
      'receiver', v_existing.receiver_snapshot, 'expires_at', v_existing.expires_at,
      'status', v_existing.status
    );
  end if;

  select value into v_receiver from public.platform_settings where key = 'gcash_receiver';

  insert into public.payment_orders (
    user_id, plan_version_id, method, status, amount_php_centavos,
    receiver_snapshot, expires_at
  ) values (
    v_user, v_plan.id, 'gcash', 'created', v_plan.price_php_centavos,
    coalesce(v_receiver, '{}'::jsonb), now() + interval '2 days'
  ) returning * into v_order;

  return jsonb_build_object(
    'ok', true, 'reused', false, 'order_id', v_order.id,
    'amount_php_centavos', v_order.amount_php_centavos,
    'receiver', v_order.receiver_snapshot, 'expires_at', v_order.expires_at,
    'status', v_order.status, 'plan_code', v_plan.plan_code, 'credits', v_plan.credits
  );
end $$;

-- 4. Receipt -------------------------------------------------------------
create or replace function public.submit_gcash_receipt(
  p_order_id uuid,
  p_reference text,
  p_object_key text,
  p_sha256 text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_order public.payment_orders%rowtype;
  v_ref text;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select * into v_order from public.payment_orders where id = p_order_id for update;

  if not found or v_order.user_id <> v_user then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_order.status not in ('created', 'pending_review') then
    return jsonb_build_object('ok', false, 'reason', 'order_closed');
  end if;

  v_ref := upper(regexp_replace(coalesce(p_reference, ''), '[^A-Za-z0-9]', '', 'g'));

  if length(v_ref) < 4 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_reference');
  end if;

  begin
    insert into public.gcash_evidence (
      order_id, reference_raw, normalized_reference, object_key, file_sha256
    ) values (
      p_order_id, coalesce(p_reference, ''), v_ref, p_object_key, p_sha256
    );
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_receipt');
  end;

  update public.payment_orders
  set status = 'pending_review'
  where id = p_order_id;

  return jsonb_build_object('ok', true, 'status', 'pending_review', 'reference', v_ref);
end $$;

-- 5. Admin review --------------------------------------------------------
create or replace function public.review_gcash_order(
  p_order_id uuid,
  p_decision text,
  p_reference text default null,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_admin uuid := auth.uid();
  v_order public.payment_orders%rowtype;
  v_plan public.plan_versions%rowtype;
  v_evidence public.gcash_evidence%rowtype;
  v_receiver text;
  v_ref text;
  v_receipt uuid;
  v_sub public.subscriptions%rowtype;
  v_active public.subscriptions%rowtype;
  v_lot uuid;
  v_starts timestamptz;
  v_ends timestamptz;
begin
  if not public.is_admin() then
    raise exception 'review_gcash_order: admin only' using errcode = '42501';
  end if;

  select * into v_order from public.payment_orders where id = p_order_id for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_order.status = 'activated' then
    select * into v_sub from public.subscriptions where payment_order_id = v_order.id;
    return jsonb_build_object(
      'ok', true, 'replay', true, 'status', 'activated',
      'subscription_id', v_sub.id
    );
  end if;

  if v_order.status <> 'pending_review' then
    return jsonb_build_object('ok', false, 'reason', 'not_reviewable', 'status', v_order.status);
  end if;

  select * into v_evidence
  from public.gcash_evidence
  where order_id = v_order.id
  order by submitted_at desc
  limit 1;

  if p_decision = 'decline' then
    update public.payment_orders
    set status = 'declined'
    where id = v_order.id;

    if found then
      update public.gcash_evidence
      set review_state = 'declined', reviewer_id = v_admin, reviewed_at = now(),
          reason = left(coalesce(p_reason, 'declined'), 500)
      where order_id = v_order.id;
    end if;

    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;

  if p_decision <> 'approve' then
    return jsonb_build_object('ok', false, 'reason', 'unknown_decision');
  end if;

  if v_evidence.id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_receipt');
  end if;

  if exists (select 1 from public.payment_allocations where order_id = v_order.id) then
    return jsonb_build_object('ok', false, 'reason', 'already_allocated');
  end if;

  select * into v_plan from public.plan_versions where id = v_order.plan_version_id;

  v_receiver := coalesce(
    nullif(v_order.receiver_snapshot ->> 'number', ''),
    'gcash-main'
  );
  v_ref := upper(regexp_replace(
    coalesce(nullif(p_reference, ''), v_evidence.normalized_reference),
    '[^A-Za-z0-9]', '', 'g'
  ));

  begin
    insert into public.gcash_receipts (
      receiver_id, normalized_reference, verified_amount_php_centavos, received_at
    ) values (
      v_receiver, v_ref, v_order.amount_php_centavos, coalesce(v_order.issued_at, now())
    ) returning id into v_receipt;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_reference');
  end;

  insert into public.payment_allocations (
    order_id, source_type, source_id, amount_php_centavos
  ) values (
    v_order.id, 'gcash_receipt', v_receipt, v_order.amount_php_centavos
  );

  select * into v_active
  from public.subscriptions
  where user_id = v_order.user_id and status = 'active' and ends_at > now()
  order by ends_at desc
  limit 1;

  if found then
    v_starts := v_active.ends_at;
  else
    v_starts := now();
  end if;

  v_ends := v_starts + make_interval(days => v_plan.ttl_days);

  insert into public.subscriptions (
    user_id, plan_version_id, payment_order_id, starts_at, ends_at, status
  ) values (
    v_order.user_id, v_plan.id, v_order.id, v_starts, v_ends,
    case when v_active.id is null then 'active' else 'queued' end
  ) returning * into v_sub;

  insert into public.credit_lots (user_id, subscription_id, granted, expires_at)
  values (v_order.user_id, v_sub.id, v_plan.credits, v_ends)
  returning id into v_lot;

  insert into public.credit_entries (lot_id, kind, units, idempotency_key, reason)
  values (v_lot, 'grant', v_plan.credits, 'grant:' || v_lot, 'subscription');

  update public.payment_orders
  set status = 'activated'
  where id = v_order.id;

  update public.gcash_evidence
  set review_state = 'approved', reviewer_id = v_admin, reviewed_at = now(),
      normalized_reference = v_ref
  where order_id = v_order.id;

  insert into public.audit_events (actor, action, target, after_data)
  values (
    v_admin, 'gcash_order.activated', v_order.id::text,
    jsonb_build_object(
      'credits', v_plan.credits, 'subscription_id', v_sub.id,
      'amount_php_centavos', v_order.amount_php_centavos, 'reference', v_ref
    )
  );

  return jsonb_build_object(
    'ok', true, 'replay', false, 'status', 'activated',
    'subscription_id', v_sub.id, 'subscription_status', v_sub.status,
    'credits', v_plan.credits, 'ends_at', v_ends
  );
end $$;

-- 6. Access --------------------------------------------------------------
-- Basahin lang ng admin ang pila; ang approval ay sa RPC pa rin.
drop policy if exists payment_orders_select_admin on public.payment_orders;
create policy payment_orders_select_admin on public.payment_orders
  for select to authenticated using (public.is_admin());

drop policy if exists gcash_evidence_select_admin on public.gcash_evidence;
create policy gcash_evidence_select_admin on public.gcash_evidence
  for select to authenticated using (public.is_admin());

revoke all on function public.create_gcash_order(text) from public, anon;
revoke all on function public.submit_gcash_receipt(uuid, text, text, text) from public, anon;
revoke all on function public.review_gcash_order(uuid, text, text, text) from public, anon;

grant execute on function public.create_gcash_order(text) to authenticated, service_role;
grant execute on function public.submit_gcash_receipt(uuid, text, text, text) to authenticated, service_role;
grant execute on function public.review_gcash_order(uuid, text, text, text) to authenticated, service_role;
