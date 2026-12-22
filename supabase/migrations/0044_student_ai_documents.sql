-- ---------------------------------------------------------------------------
-- 0044 — PDF na kalakip sa usapan
--
-- Ang `pdf` flag ay nasa plan mula pa noong 0041, pero walang paraan para
-- magpasa ng PDF. Dito naka-store ang text na nakuha mula sa file, para
-- maipadala ito sa model sa bawat tanong ng usapan — at para mabura kasama ng
-- usapan o ng account.
--
-- Hindi naka-store ang PDF file mismo: text lang. Sapat ito para sa pagsagot
-- at hindi nagdadagdag ng malaking blob sa database.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid references public.chat_conversations (id) on delete cascade,
  filename text not null check (char_length(filename) between 1 and 200),
  pages integer not null default 0 check (pages >= 0),
  chars integer not null default 0 check (chars >= 0),
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_documents_user_idx
  on public.chat_documents (user_id, created_at desc);

create index if not exists chat_documents_conversation_idx
  on public.chat_documents (conversation_id, created_at desc);

alter table public.chat_documents enable row level security;

drop policy if exists "documents_select_own" on public.chat_documents;
create policy "documents_select_own" on public.chat_documents
  for select using (auth.uid() = user_id);

drop policy if exists "documents_insert_own" on public.chat_documents;
create policy "documents_insert_own" on public.chat_documents
  for insert with check (
    auth.uid() = user_id
    and (
      conversation_id is null
      or exists (
        select 1 from public.chat_conversations c
         where c.id = conversation_id and c.user_id = auth.uid()
      )
    )
  );

drop policy if exists "documents_update_own" on public.chat_documents;
create policy "documents_update_own" on public.chat_documents
  for update using (auth.uid() = user_id) with check (
    auth.uid() = user_id
    and (
      conversation_id is null
      or exists (
        select 1 from public.chat_conversations c
         where c.id = conversation_id and c.user_id = auth.uid()
      )
    )
  );

drop policy if exists "documents_delete_own" on public.chat_documents;
create policy "documents_delete_own" on public.chat_documents
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.chat_documents to authenticated;
grant all on public.chat_documents to service_role;
