create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  language text not null default 'fil' check (language in ('en', 'fil')),
  morning_reminder boolean not null default true,
  evening_reminder boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Push subscriptions are readable by owner" on public.push_subscriptions;
create policy "Push subscriptions are readable by owner"
  on public.push_subscriptions for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Push subscriptions are insertable by owner" on public.push_subscriptions;
create policy "Push subscriptions are insertable by owner"
  on public.push_subscriptions for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Push subscriptions are updatable by owner" on public.push_subscriptions;
create policy "Push subscriptions are updatable by owner"
  on public.push_subscriptions for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Push subscriptions are deletable by owner" on public.push_subscriptions;
create policy "Push subscriptions are deletable by owner"
  on public.push_subscriptions for delete
  to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on table public.push_subscriptions to authenticated;
