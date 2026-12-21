-- ---------------------------------------------------------------------------
-- 0032 — Ibalik ang chat_messages
--
-- Ginawa ito ng 0001, at walang migration na gumagawa muli. Kapag na-drop
-- nang manu-mano, babagsak ang /api/chat pagkatapos ng sagot — bayad na ang
-- credits, wala namang naitalang usapan.
--
-- Kapareho ito ng 0001. Idempotent: kung nandiyan pa, wala itong gagawin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_user_created_idx
  on public.chat_messages (user_id, created_at desc);

alter table public.chat_messages enable row level security;

drop policy if exists "chat_select_own" on public.chat_messages;
create policy "chat_select_own" on public.chat_messages
  for select using (auth.uid() = user_id);

drop policy if exists "chat_insert_own" on public.chat_messages;
create policy "chat_insert_own" on public.chat_messages
  for insert with check (auth.uid() = user_id);

drop policy if exists "chat_delete_own" on public.chat_messages;
create policy "chat_delete_own" on public.chat_messages
  for delete using (auth.uid() = user_id);

-- Sa Supabase, may default privileges ang authenticated. Dito hayagang
-- ibinibigay para hindi umasa sa default ng project.
grant select, insert, delete on public.chat_messages to authenticated;
grant all on public.chat_messages to service_role;
