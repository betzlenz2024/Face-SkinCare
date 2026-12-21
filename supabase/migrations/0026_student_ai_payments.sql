-- ---------------------------------------------------------------------------
-- 0026 — Student AI: payment orders, GCash review, G$ quotes at audit
--
-- Isang order, isang activation. Ang ebidensya (receipt o chain event) ay
-- hindi kapareho ng bayad: kailangan ng payment_allocation bago mag-grant.
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Payment orders -----------------------------------------------------
create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_version_id uuid not null references public.plan_versions (id),
  method text not null check (method in ('gcash', 'gooddollar')),
  status text not null default 'created'
    check (status in (
      'created', 'pending_review', 'awaiting_transfer', 'detected', 'confirming',
      'confirmed', 'activated', 'declined', 'expired', 'exception', 'cancelled'
    )),
  amount_php_centavos integer not null check (amount_php_centavos > 0),
  receiver_snapshot jsonb not null default '{}'::jsonb,
  quote_id uuid,
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists payment_orders_user_idx
  on public.payment_orders (user_id, created_at desc);
create index if not exists payment_orders_status_idx
  on public.payment_orders (status, created_at);

-- 2. GCash evidence -----------------------------------------------------
create table if not exists public.gcash_evidence (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.payment_orders (id) on delete cascade,
  reference_raw text not null,
  normalized_reference text not null,
  object_key text not null,
  file_sha256 text not null,
  submitted_at timestamptz not null default now(),
  review_state text not null default 'pending'
    check (review_state in ('pending', 'approved', 'declined')),
  reviewer_id uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  reason text
);

create index if not exists gcash_evidence_order_idx
  on public.gcash_evidence (order_id, submitted_at desc);
create unique index if not exists gcash_evidence_hash_idx
  on public.gcash_evidence (file_sha256);

-- 3. Verified GCash receipts (admin-matched, source of truth) -----------
create table if not exists public.gcash_receipts (
  id uuid primary key default gen_random_uuid(),
  receiver_id text not null,
  normalized_reference text not null,
  verified_amount_php_centavos integer not null check (verified_amount_php_centavos > 0),
  received_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (receiver_id, normalized_reference)
);

-- 4. G$ quotes ----------------------------------------------------------
create table if not exists public.crypto_quotes (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  token_contract text not null,
  token_decimals integer not null check (token_decimals >= 0 and token_decimals <= 36),
  deposit_address text not null unique,
  amount_atomic numeric(78, 0) not null check (amount_atomic > 0),
  rate_snapshot jsonb not null default '{}'::jsonb,
  source text not null,
  start_block bigint not null check (start_block >= 0),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > issued_at)
);

alter table public.payment_orders
  drop constraint if exists payment_orders_quote_fk;
alter table public.payment_orders
  add constraint payment_orders_quote_fk
  foreign key (quote_id) references public.crypto_quotes (id) on delete set null;

-- 5. Chain events -------------------------------------------------------
create table if not exists public.chain_events (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  tx_hash text not null,
  log_index integer not null check (log_index >= 0),
  block_hash text,
  block_height bigint,
  block_time timestamptz,
  token_contract text not null,
  sender text not null,
  receiver text not null,
  amount_atomic numeric(78, 0) not null check (amount_atomic > 0),
  finality text not null default 'detected'
    check (finality in ('detected', 'confirming', 'confirmed', 'reorged')),
  created_at timestamptz not null default now(),
  unique (chain_id, tx_hash, log_index)
);

create index if not exists chain_events_receiver_idx
  on public.chain_events (receiver, created_at);

-- 6. Allocations --------------------------------------------------------
create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.payment_orders (id) on delete cascade,
  source_type text not null check (source_type in ('gcash_receipt', 'chain_event')),
  source_id uuid not null,
  amount_php_centavos integer not null check (amount_php_centavos > 0),
  status text not null default 'allocated'
    check (status in ('allocated', 'reversed', 'refunded')),
  created_at timestamptz not null default now(),
  unique (source_type, source_id)
);

-- 7. Generated and uploaded assets --------------------------------------
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('receipt', 'attachment', 'generated_image')),
  bucket text not null,
  object_path text not null,
  checksum text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (bucket, object_path)
);

-- 8. Durable jobs -------------------------------------------------------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  job_key text not null unique,
  kind text not null,
  state text not null default 'queued'
    check (state in ('queued', 'running', 'done', 'failed', 'dead')),
  attempts integer not null default 0 check (attempts >= 0),
  lease_until timestamptz,
  retry_at timestamptz,
  payload jsonb not null default '{}'::jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists jobs_due_idx
  on public.jobs (state, retry_at);

-- 9. Audit --------------------------------------------------------------
create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  actor uuid references auth.users (id) on delete set null,
  action text not null,
  target text,
  before_data jsonb,
  after_data jsonb,
  correlation_id text,
  created_at timestamptz not null default now()
);

drop trigger if exists audit_events_append_only on public.audit_events;
create trigger audit_events_append_only
  before update on public.audit_events
  for each row execute function public.forbid_row_update();

-- 10. Conversations -----------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users (id) on delete cascade,
  name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists conversations_owner_idx
  on public.conversations (owner_user_id, updated_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  model text,
  usage_id uuid references public.usage_requests (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_idx
  on public.messages (conversation_id, created_at);

-- 11. Link subscriptions to the order that paid for them ---------------
alter table public.subscriptions
  drop constraint if exists subscriptions_payment_order_fk;
alter table public.subscriptions
  add constraint subscriptions_payment_order_fk
  foreign key (payment_order_id) references public.payment_orders (id) on delete set null;

-- 12. Access ------------------------------------------------------------
alter table public.payment_orders enable row level security;
alter table public.gcash_evidence enable row level security;
alter table public.gcash_receipts enable row level security;
alter table public.crypto_quotes enable row level security;
alter table public.chain_events enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.assets enable row level security;
alter table public.jobs enable row level security;
alter table public.audit_events enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

drop policy if exists payment_orders_select_own on public.payment_orders;
create policy payment_orders_select_own on public.payment_orders
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists gcash_evidence_select_own on public.gcash_evidence;
create policy gcash_evidence_select_own on public.gcash_evidence
  for select to authenticated using (
    exists (
      select 1 from public.payment_orders o
      where o.id = gcash_evidence.order_id and o.user_id = auth.uid()
    )
  );

drop policy if exists crypto_quotes_select_own on public.crypto_quotes;
create policy crypto_quotes_select_own on public.crypto_quotes
  for select to authenticated using (
    exists (
      select 1 from public.payment_orders o
      where o.quote_id = crypto_quotes.id and o.user_id = auth.uid()
    )
  );

drop policy if exists assets_select_own on public.assets;
create policy assets_select_own on public.assets
  for select to authenticated using (auth.uid() = owner_user_id);

drop policy if exists conversations_own on public.conversations;
create policy conversations_own on public.conversations
  for all to authenticated
  using (auth.uid() = owner_user_id)
  with check (auth.uid() = owner_user_id);

drop policy if exists messages_own on public.messages;
create policy messages_own on public.messages
  for all to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.owner_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id and c.owner_user_id = auth.uid()
    )
  );

revoke all on public.payment_orders, public.gcash_evidence, public.gcash_receipts,
  public.crypto_quotes, public.chain_events, public.payment_allocations,
  public.assets, public.jobs, public.audit_events, public.conversations,
  public.messages from anon, authenticated;

grant select on public.payment_orders, public.gcash_evidence, public.crypto_quotes,
  public.assets to authenticated;
grant select, insert, update, delete on public.conversations, public.messages to authenticated;

grant all on public.payment_orders, public.gcash_evidence, public.gcash_receipts,
  public.crypto_quotes, public.chain_events, public.payment_allocations,
  public.assets, public.jobs, public.audit_events, public.conversations,
  public.messages to service_role;
grant usage, select on all sequences in schema public to service_role;
