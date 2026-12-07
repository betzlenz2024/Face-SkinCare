-- ---------------------------------------------------------------------------
-- routine_logs (araw-araw na check-in ng mga hakbang sa rutin)
--
-- Isang row kada hakbang kada araw. Ang "tapos na" ay kinakatawan ng
-- pagkakaroon ng row, kaya insert/delete lang ang kailangan — walang update.
-- ---------------------------------------------------------------------------
create table if not exists public.routine_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  log_date date not null,
  period text not null check (period in ('morning', 'evening')),
  step_key text not null,
  completed_at timestamptz not null default now(),
  unique (user_id, log_date, step_key)
);

create index if not exists routine_logs_user_date_idx
  on public.routine_logs (user_id, log_date desc);

alter table public.routine_logs enable row level security;

drop policy if exists "routine_logs_select_own" on public.routine_logs;
create policy "routine_logs_select_own" on public.routine_logs
  for select using (auth.uid() = user_id);

drop policy if exists "routine_logs_insert_own" on public.routine_logs;
create policy "routine_logs_insert_own" on public.routine_logs
  for insert with check (auth.uid() = user_id);

drop policy if exists "routine_logs_delete_own" on public.routine_logs;
create policy "routine_logs_delete_own" on public.routine_logs
  for delete using (auth.uid() = user_id);

grant select, insert, delete on table public.routine_logs to authenticated;
