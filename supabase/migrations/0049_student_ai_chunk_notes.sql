-- ---------------------------------------------------------------------------
-- 0049 — Buong file, hindi lang ang kaugnay na pahina
--
-- Ang chunking (0047) ay pumipili ng kaugnay na pahina kada tanong. Iyon ang
-- tama para sa "ano ang nasa Kabanata 8?", pero mali para sa "ibuod ang buong
-- thesis" — hindi kayang ipadala ang 200 pahina sa isang tanong.
--
-- Dito naka-store ang isang maikling note kada chunk. Kapag kumpleto na ang
-- lahat ng note, ang buong file ay ~120 tokens kada chunk — kasya sa budget,
-- at ang bawat susunod na tanong ay may buong saklaw.
--
-- Idempotent: ligtas ulitin.
-- ---------------------------------------------------------------------------

alter table public.chat_document_chunks
  add column if not exists note text,
  add column if not exists noted_at timestamptz;

-- Ang paghahanap ng natitirang chunk ay laging "wala pang note".
create index if not exists chat_document_chunks_pending_idx
  on public.chat_document_chunks (document_id, idx)
  where note is null;
