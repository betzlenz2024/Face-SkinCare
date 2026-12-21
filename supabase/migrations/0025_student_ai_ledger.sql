-- ---------------------------------------------------------------------------
-- 0025 — Student AI: plans, trial, subscriptions at ang credit ledger
--
-- Ang bawat credit ay may pinagmulan (trial o subscription). Ang ledger ay
-- append-only: hold -> consume/release, hindi basta binabago ang balanse.
-- Pera: integer centavos (bayad), bigint micro-PHP (gastos sa provider).
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

-- 1. Plans --------------------------------------------------------------
create table if not exists public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null check (plan_code in ('trial', 'basic', 'plus', 'pro')),
  version integer not null check (version > 0),
  price_php_centavos integer not null check (price_php_centavos >= 0),
  credits integer not null check (credits > 0),
  ttl_days integer not null check (ttl_days > 0),
  feature_flags jsonb not null default '{}'::jsonb,
  effective_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (plan_code, version)
);

insert into public.plan_versions (plan_code, version, price_php_centavos, credits, ttl_days, feature_flags)
values
  ('trial', 1,     0,  30,  7, '{"models":["basic"],"images":false,"pdf":false}'),
  ('basic', 1,  4900, 150, 30, '{"models":["basic"],"images":"standard","pdf":false}'),
  ('plus',  1,  9900, 300, 30, '{"models":["basic","advanced"],"images":"standard","pdf":true}'),
  ('pro',   1, 19900, 600, 30, '{"models":["basic","advanced","reasoning"],"images":"high","pdf":true}')
on conflict (plan_code, version) do nothing;

-- Ang plan version ay hindi na binabago pagkatapos malikha; gumawa ng bago.
create or replace function public.forbid_row_update()
returns trigger language plpgsql as $$
begin
  raise exception 'immutable row: % cannot be updated, create a new version', tg_table_name;
end $$;

drop trigger if exists plan_versions_immutable on public.plan_versions;
create trigger plan_versions_immutable
  before update on public.plan_versions
  for each row execute function public.forbid_row_update();

-- 2. Trial campaign -----------------------------------------------------
create table if not exists public.trial_campaigns (
  id text primary key,
  name text not null,
  slots integer not null check (slots > 0),
  slots_used integer not null default 0 check (slots_used >= 0),
  budget_php_micros bigint not null check (budget_php_micros >= 0),
  spent_php_micros bigint not null default 0 check (spent_php_micros >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (slots_used <= slots)
);

insert into public.trial_campaigns (id, name, slots, budget_php_micros)
values ('pilot-2026', '100-student pilot', 100, 300000000)
on conflict (id) do nothing;

create table if not exists public.trial_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  campaign_id text not null references public.trial_campaigns (id),
  plan_version_id uuid not null references public.plan_versions (id),
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  budget_hold_php_micros bigint not null default 0 check (budget_hold_php_micros >= 0),
  check (expires_at > granted_at)
);

-- 3. Subscriptions ------------------------------------------------------
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_version_id uuid not null references public.plan_versions (id),
  payment_order_id uuid unique,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'active'
    check (status in ('queued', 'active', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- Isang active na subscription kada user; ang renewal ay 'queued'.
create unique index if not exists subscriptions_one_active_idx
  on public.subscriptions (user_id) where status = 'active';

-- 4. Credit lots --------------------------------------------------------
create table if not exists public.credit_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  trial_grant_id uuid references public.trial_grants (id) on delete cascade,
  subscription_id uuid references public.subscriptions (id) on delete cascade,
  granted integer not null check (granted > 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check ((trial_grant_id is null) <> (subscription_id is null))
);

create index if not exists credit_lots_user_expiry_idx
  on public.credit_lots (user_id, expires_at);

-- 5. Ledger -------------------------------------------------------------
create table if not exists public.credit_entries (
  id bigint generated always as identity primary key,
  lot_id uuid not null references public.credit_lots (id) on delete cascade,
  kind text not null check (kind in ('grant', 'hold', 'consume', 'release', 'expire', 'adjust')),
  units integer not null check (units <> 0),
  request_id uuid,
  idempotency_key text unique,
  actor uuid references auth.users (id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists credit_entries_lot_idx
  on public.credit_entries (lot_id, created_at);

-- Append-only: hindi maaaring i-update ang history. Delete ay pinapayagan
-- lamang para sa account erasure (cascade).
drop trigger if exists credit_entries_append_only on public.credit_entries;
create trigger credit_entries_append_only
  before update on public.credit_entries
  for each row execute function public.forbid_row_update();

-- 6. Model rates --------------------------------------------------------
create table if not exists public.model_rates (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  model text not null,
  version integer not null check (version > 0),
  input_usd_per_mtok numeric(12, 6) not null check (input_usd_per_mtok >= 0),
  output_usd_per_mtok numeric(12, 6) not null check (output_usd_per_mtok >= 0),
  image_usd_max numeric(12, 6) check (image_usd_max is null or image_usd_max >= 0),
  max_output_tokens integer not null check (max_output_tokens > 0),
  usd_to_php numeric(10, 4) not null check (usd_to_php > 0),
  buffer_ratio numeric(5, 4) not null default 0.25 check (buffer_ratio >= 0),
  php_per_credit_micros bigint not null default 100000 check (php_per_credit_micros > 0),
  effective_at timestamptz not null default now(),
  unique (provider, model, version)
);

drop trigger if exists model_rates_immutable on public.model_rates;
create trigger model_rates_immutable
  before update on public.model_rates
  for each row execute function public.forbid_row_update();

-- 7. Usage requests -----------------------------------------------------
create table if not exists public.usage_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  model_rate_id uuid not null references public.model_rates (id),
  lot_id uuid references public.credit_lots (id) on delete set null,
  status text not null default 'reserved'
    check (status in ('reserved', 'in_flight', 'settled', 'released', 'unknown')),
  reserved_units integer not null check (reserved_units > 0),
  actual_units integer check (actual_units is null or actual_units >= 0),
  cap_php_micros bigint not null check (cap_php_micros >= 0),
  actual_php_micros bigint check (actual_php_micros is null or actual_php_micros >= 0),
  provider_request_id text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index if not exists usage_requests_status_idx
  on public.usage_requests (status, created_at);

-- 8. Provider budget ----------------------------------------------------
create table if not exists public.budget_periods (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('global', 'trial', 'paid')),
  period_start timestamptz not null,
  period_end timestamptz not null,
  limit_php_micros bigint not null check (limit_php_micros >= 0),
  unique (scope, period_start),
  check (period_end > period_start)
);

create table if not exists public.budget_entries (
  id bigint generated always as identity primary key,
  period_id uuid not null references public.budget_periods (id) on delete cascade,
  kind text not null check (kind in ('reserve', 'spend', 'release')),
  php_micros bigint not null check (php_micros <> 0),
  request_id uuid references public.usage_requests (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (request_id, kind)
);

drop trigger if exists budget_entries_append_only on public.budget_entries;
create trigger budget_entries_append_only
  before update on public.budget_entries
  for each row execute function public.forbid_row_update();

-- 9. Access -------------------------------------------------------------
alter table public.plan_versions enable row level security;
alter table public.trial_campaigns enable row level security;
alter table public.trial_grants enable row level security;
alter table public.subscriptions enable row level security;
alter table public.credit_lots enable row level security;
alter table public.credit_entries enable row level security;
alter table public.model_rates enable row level security;
alter table public.usage_requests enable row level security;
alter table public.budget_periods enable row level security;
alter table public.budget_entries enable row level security;

drop policy if exists plan_versions_read on public.plan_versions;
create policy plan_versions_read on public.plan_versions
  for select to authenticated using (true);

drop policy if exists model_rates_read on public.model_rates;
create policy model_rates_read on public.model_rates
  for select to authenticated using (true);

drop policy if exists trial_grants_select_own on public.trial_grants;
create policy trial_grants_select_own on public.trial_grants
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists credit_lots_select_own on public.credit_lots;
create policy credit_lots_select_own on public.credit_lots
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists credit_entries_select_own on public.credit_entries;
create policy credit_entries_select_own on public.credit_entries
  for select to authenticated using (
    exists (
      select 1 from public.credit_lots l
      where l.id = credit_entries.lot_id and l.user_id = auth.uid()
    )
  );

drop policy if exists usage_requests_select_own on public.usage_requests;
create policy usage_requests_select_own on public.usage_requests
  for select to authenticated using (auth.uid() = user_id);

-- Students can read; only the backend writes balances and payments.
revoke all on public.plan_versions, public.trial_campaigns, public.trial_grants,
  public.subscriptions, public.credit_lots, public.credit_entries,
  public.model_rates, public.usage_requests, public.budget_periods,
  public.budget_entries from anon, authenticated;

grant select on public.plan_versions, public.model_rates to authenticated;
grant select on public.trial_grants, public.subscriptions, public.credit_lots,
  public.credit_entries, public.usage_requests to authenticated;
grant all on public.plan_versions, public.trial_campaigns, public.trial_grants,
  public.subscriptions, public.credit_lots, public.credit_entries,
  public.model_rates, public.usage_requests, public.budget_periods,
  public.budget_entries to service_role;
grant usage, select on all sequences in schema public to service_role;
