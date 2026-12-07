-- ---------------------------------------------------------------------------
-- Push notification sa admin kapag may bagong order (0009)
--
-- Hiwalay sa routine reminders: ang admin ay pwedeng makatanggap ng order
-- alerts kahit patay ang morning/evening reminder.
-- ---------------------------------------------------------------------------

alter table public.push_subscriptions
  add column if not exists order_alerts boolean not null default false;

create index if not exists push_subscriptions_order_alerts_idx
  on public.push_subscriptions (user_id)
  where order_alerts;

-- ---------------------------------------------------------------------------
-- Grants para sa service_role
--
-- Ang service_role ay lumalampas sa RLS pero HINDI sa table privileges. Kung
-- wala ito, "permission denied for table profiles" ang /api/push/order at ang
-- admin proof preview — tahimik na bigo.
-- ---------------------------------------------------------------------------
grant select on table public.profiles to service_role;
grant select on table public.orders to service_role;
