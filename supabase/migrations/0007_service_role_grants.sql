-- ---------------------------------------------------------------------------
-- Grants para sa service_role (0007)
--
-- Ang service_role ay lumalampas sa RLS, pero HINDI nito nilalampasan ang
-- table privileges. Wala pang grant sa service_role sa 0001-0006 — lahat
-- nakalaan sa authenticated — kaya "permission denied for table
-- push_subscriptions" ang cron at walang paalalang nakakalabas.
--
-- Ito lang ang kailangan ng background job; walang insert dahil ang
-- subscription ay galing sa browser (authenticated + RLS).
-- ---------------------------------------------------------------------------
grant select, update, delete on table public.push_subscriptions to service_role;

grant select on table public.routine_logs to service_role;
