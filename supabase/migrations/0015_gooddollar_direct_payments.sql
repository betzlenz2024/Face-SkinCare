-- Direct GoodDollar payments on Celo (chain ID 42220).
-- Orders and on-chain verification records are written only by trusted server routes.

create table if not exists public.gooddollar_payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pack_id text not null references public.scan_packs (id),
  price_php integer not null check (price_php > 0),
  credits integer not null check (credits > 0),
  chain_id integer not null default 42220 check (chain_id = 42220),
  token_address text not null,
  payer_address text not null,
  receiver_address text not null,
  rate_php numeric(38, 24) not null check (rate_php > 0),
  rate_updated_at timestamptz not null,
  required_amount_wei numeric(78, 0) not null check (required_amount_wei > 0),
  send_amount_wei numeric(78, 0) not null check (send_amount_wei >= required_amount_wei),
  estimated_fee_wei numeric(78, 0) not null default 0 check (estimated_fee_wei >= 0),
  sender_pays_fee boolean not null default false,
  status text not null default 'awaiting_signature'
    check (status in ('awaiting_signature', 'awaiting_payment', 'confirming', 'underpaid', 'paid', 'expired')),
  expires_at timestamptz not null,
  authorized_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists gooddollar_payment_orders_user_created_idx
  on public.gooddollar_payment_orders (user_id, created_at desc);
create index if not exists gooddollar_payment_orders_status_expiry_idx
  on public.gooddollar_payment_orders (status, expires_at);

create table if not exists public.gooddollar_payment_topup_quotes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.gooddollar_payment_orders (id) on delete cascade,
  required_amount_wei numeric(78, 0) not null check (required_amount_wei > 0),
  send_amount_wei numeric(78, 0) not null check (send_amount_wei >= required_amount_wei),
  estimated_fee_wei numeric(78, 0) not null default 0 check (estimated_fee_wei >= 0),
  sender_pays_fee boolean not null default false,
  status text not null default 'quoted' check (status in ('quoted', 'used')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists gooddollar_topup_quotes_order_idx
  on public.gooddollar_payment_topup_quotes (order_id, created_at desc);

create table if not exists public.gooddollar_payment_transactions (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.gooddollar_payment_orders (id) on delete cascade,
  topup_quote_id uuid references public.gooddollar_payment_topup_quotes (id) on delete set null,
  tx_hash text not null unique check (tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  received_amount_wei numeric(78, 0) not null check (received_amount_wei > 0),
  block_number bigint not null check (block_number >= 0),
  status text not null default 'confirming' check (status in ('confirming', 'confirmed')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists gooddollar_payment_transactions_order_idx
  on public.gooddollar_payment_transactions (order_id, status);
create unique index if not exists gooddollar_payment_transactions_topup_unique_idx
  on public.gooddollar_payment_transactions (topup_quote_id)
  where topup_quote_id is not null;

alter table public.credit_ledger
  add column if not exists gooddollar_order_id uuid
    references public.gooddollar_payment_orders (id) on delete set null;
create unique index if not exists credit_ledger_gooddollar_order_unique_idx
  on public.credit_ledger (gooddollar_order_id)
  where gooddollar_order_id is not null;

alter table public.gooddollar_payment_orders enable row level security;
alter table public.gooddollar_payment_topup_quotes enable row level security;
alter table public.gooddollar_payment_transactions enable row level security;
revoke all on table public.gooddollar_payment_orders from anon, authenticated;
revoke all on table public.gooddollar_payment_topup_quotes from anon, authenticated;
revoke all on table public.gooddollar_payment_transactions from anon, authenticated;
grant all on table public.gooddollar_payment_orders to service_role;
grant all on table public.gooddollar_payment_topup_quotes to service_role;
grant all on table public.gooddollar_payment_transactions to service_role;

create or replace function public.settle_gooddollar_payment(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_order public.gooddollar_payment_orders%rowtype;
  confirmed_total numeric(78, 0);
  next_balance integer;
begin
  select * into payment_order
  from public.gooddollar_payment_orders
  where id = p_order_id
  for update;

  if not found then
    return false;
  end if;
  if payment_order.status = 'paid' then
    return true;
  end if;
  if payment_order.status not in ('awaiting_payment', 'confirming', 'underpaid') then
    return false;
  end if;

  select coalesce(sum(received_amount_wei), 0)
  into confirmed_total
  from public.gooddollar_payment_transactions
  where order_id = p_order_id and status = 'confirmed';

  if confirmed_total < payment_order.required_amount_wei then
    return false;
  end if;

  update public.profiles
  set scan_credits = scan_credits + payment_order.credits
  where id = payment_order.user_id
  returning scan_credits into next_balance;

  if not found then
    raise exception 'profile_missing';
  end if;

  insert into public.credit_ledger (
    user_id, delta, reason, balance_after, gooddollar_order_id
  ) values (
    payment_order.user_id,
    payment_order.credits,
    'gooddollar_purchase',
    next_balance,
    payment_order.id
  );

  update public.gooddollar_payment_orders
  set status = 'paid', paid_at = now()
  where id = p_order_id;

  return true;
end;
$$;

revoke all on function public.settle_gooddollar_payment(uuid) from public, anon, authenticated;
grant execute on function public.settle_gooddollar_payment(uuid) to service_role;
