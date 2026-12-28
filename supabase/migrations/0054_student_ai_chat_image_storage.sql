-- ---------------------------------------------------------------------------
-- 0054 — Store original chat images privately for direct multimodal requests.
-- Existing image documents remain readable through their OCR text because both
-- image columns are nullable. The service-role API is the only storage client.
-- Idempotent: safe to re-run.
-- ---------------------------------------------------------------------------

alter table public.chat_documents
  add column if not exists image_path text;

alter table public.chat_documents
  add column if not exists image_mime text;

alter table public.chat_documents
  drop constraint if exists chat_documents_image_mime_check;
alter table public.chat_documents
  add constraint chat_documents_image_mime_check
  check (image_mime is null or image_mime in ('image/jpeg', 'image/png', 'image/webp', 'image/gif'));

alter table public.chat_documents
  drop constraint if exists chat_documents_image_pair_check;
alter table public.chat_documents
  add constraint chat_documents_image_pair_check
  check ((image_path is null) = (image_mime is null));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 4194304, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = false,
      file_size_limit = 4194304,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
