-- Pin: ang mga usapang palaging binabalikan ay nananatili sa taas, kahit
-- matabunan na sila ng mas bagong usapan.
alter table public.chat_conversations
  add column if not exists pinned boolean not null default false;

create index if not exists chat_conversations_pinned_idx
  on public.chat_conversations (user_id, pinned desc, updated_at desc);
