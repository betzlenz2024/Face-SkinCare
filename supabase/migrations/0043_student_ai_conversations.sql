-- ---------------------------------------------------------------------------
-- 0043 — Mga usapan (conversation list)
--
-- Isang flat na history lang dati: lahat ng mensahe ng user ay magkadikit, at
-- walang paraan para magsimula ng bagong usapan. Dito nagiging thread ang chat.
--
-- Bagong table: `chat_conversations` (isa kada usapan).
-- Bagong column: `chat_messages.conversation_id`.
--
-- Ang lumang mensahe ay hindi binubura: binubuo sila sa isang usapan na
-- pinangalanang "Mga dating usapan", para may makita pa rin ang user.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default 'Bagong chat'
    check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_conversations_user_updated_idx
  on public.chat_conversations (user_id, updated_at desc);

alter table public.chat_conversations enable row level security;

drop policy if exists "conversations_select_own" on public.chat_conversations;
create policy "conversations_select_own" on public.chat_conversations
  for select using (auth.uid() = user_id);

drop policy if exists "conversations_insert_own" on public.chat_conversations;
create policy "conversations_insert_own" on public.chat_conversations
  for insert with check (auth.uid() = user_id);

drop policy if exists "conversations_update_own" on public.chat_conversations;
create policy "conversations_update_own" on public.chat_conversations
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "conversations_delete_own" on public.chat_conversations;
create policy "conversations_delete_own" on public.chat_conversations
  for delete using (auth.uid() = user_id);

grant select, insert, update, delete on public.chat_conversations to authenticated;
grant all on public.chat_conversations to service_role;

-- ---------------------------------------------------------------------------
-- Mga mensahe: isang usapan kada thread
-- ---------------------------------------------------------------------------

alter table public.chat_messages
  add column if not exists conversation_id uuid
    references public.chat_conversations (id) on delete cascade;

create index if not exists chat_messages_conversation_idx
  on public.chat_messages (conversation_id, created_at);

-- Ang dating policy ay tumitingin lang sa `user_id`. Kung hindi i-check ang
-- usapan, pwedeng magsulat ang isang user sa thread ng iba.
drop policy if exists "chat_insert_own" on public.chat_messages;
create policy "chat_insert_own" on public.chat_messages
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

-- ---------------------------------------------------------------------------
-- Backfill: isang usapan para sa mga dating mensahe
-- ---------------------------------------------------------------------------

insert into public.chat_conversations (user_id, title, created_at, updated_at)
select m.user_id,
       'Mga dating usapan',
       min(m.created_at),
       max(m.created_at)
  from public.chat_messages m
 where m.conversation_id is null
   and not exists (
     select 1 from public.chat_conversations c where c.user_id = m.user_id
   )
 group by m.user_id;

update public.chat_messages m
   set conversation_id = c.id
  from public.chat_conversations c
 where m.conversation_id is null
   and c.user_id = m.user_id
   and c.title = 'Mga dating usapan';

-- ---------------------------------------------------------------------------
-- Kapag may bagong mensahe, umuusog ang usapan sa itaas ng listahan
-- ---------------------------------------------------------------------------

create or replace function public.touch_conversation()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.conversation_id is not null then
    update public.chat_conversations
       set updated_at = now()
     where id = new.conversation_id;
  end if;
  return new;
end $$;

drop trigger if exists chat_messages_touch_conversation on public.chat_messages;
create trigger chat_messages_touch_conversation
  after insert on public.chat_messages
  for each row execute function public.touch_conversation();
