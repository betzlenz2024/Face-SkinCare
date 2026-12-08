-- ---------------------------------------------------------------------------
-- Kulang na SELECT grant sa chat_messages (0018)
--
-- Ang "chat_select_own" policy ay naghihigpit sa sariling rows, pero hindi ito
-- nagbibigay ng SQL privilege. Ang 0002 ay nagbigay ng insert at delete lang,
-- kaya bumabagsak ang count query ng daily limit sa /api/chat:
--
--   "Hindi mabasa ang chat limit mo. Pakisubukan muli."
--
-- Idempotent — safe patakbuhin kahit ilang beses.
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.chat_messages') is null then
    raise exception 'Wala ang public.chat_messages — patakbuhin muna ang 0001_init.sql';
  end if;
end;
$$;

grant select on table public.chat_messages to authenticated;

-- Ibalik ang policy kung nawala. Sariling rows lang ang mababasa.
drop policy if exists "chat_select_own" on public.chat_messages;
create policy "chat_select_own" on public.chat_messages
  for select using (auth.uid() = user_id);
