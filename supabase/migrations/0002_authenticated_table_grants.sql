-- Row-level security policies do not grant SQL table privileges by themselves.
-- These grants enable only the operations used by the app; the existing RLS
-- policies continue to restrict each operation to the signed-in user's rows.

grant select, update on table public.profiles to authenticated;

grant select, insert, delete on table public.scans to authenticated;

grant select, insert, delete on table public.reports to authenticated;

grant insert, delete on table public.chat_messages to authenticated;
