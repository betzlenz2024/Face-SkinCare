-- ---------------------------------------------------------------------------
-- 0047 — Hinahati ang file para mabasa ang buo
--
-- Noong 0044, buong text ng PDF ang ipinapadala sa bawat tanong, kaya ang
-- 60-pahinang file ay pinuputol sa unang 24k tokens at hindi na nakikita ang
-- natitira. Dito naka-store ang text sa maliliit na piraso na may tandang
-- pahina, para sa bawat tanong ay ang kaugnay na pahina lang ang ipadala.
--
-- Walang bayad ang bawat chunk: lokal na keyword scoring lang, walang
-- embeddings at walang dagdag na provider call. Bumaba pa ang gastos dahil
-- hindi na nagpapadala ng walang kaugnay na pahina.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.chat_documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  idx integer not null check (idx >= 0),
  page_from integer not null default 0 check (page_from >= 0),
  page_to integer not null default 0 check (page_to >= 0),
  content text not null check (char_length(content) > 0),
  tokens integer not null default 0 check (tokens >= 0),
  created_at timestamptz not null default now(),
  unique (document_id, idx)
);

create index if not exists chat_document_chunks_document_idx
  on public.chat_document_chunks (document_id, idx);

alter table public.chat_document_chunks enable row level security;

drop policy if exists "document_chunks_select_own" on public.chat_document_chunks;
create policy "document_chunks_select_own" on public.chat_document_chunks
  for select using (auth.uid() = user_id);

drop policy if exists "document_chunks_insert_own" on public.chat_document_chunks;
create policy "document_chunks_insert_own" on public.chat_document_chunks
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.chat_documents d
       where d.id = document_id and d.user_id = auth.uid()
    )
  );

drop policy if exists "document_chunks_delete_own" on public.chat_document_chunks;
create policy "document_chunks_delete_own" on public.chat_document_chunks
  for delete using (auth.uid() = user_id);

grant select, insert, delete on public.chat_document_chunks to authenticated;
grant all on public.chat_document_chunks to service_role;
