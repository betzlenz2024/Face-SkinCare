-- ---------------------------------------------------------------------------
-- Storage bucket para sa proof of payment (0011)
--
-- Idempotent ito para hindi masira ang existing na setup, at para kumpleto ang
-- bagong Supabase project sa isang patakbo lang:
--
--   * private ang bucket — signed URL (300s) ang gamit ng admin sa
--     /api/admin/proof, kaya hindi kailangang public
--   * 5 MB limit — tugma sa check ng /buy (MAX_BYTES)
--   * ang user ay makaka-upload at makakabasa lang sa sariling folder,
--     na ang pangalan ay ang kanyang user id
--
-- Ginawa na ng 0008 ang bucket at ang INSERT policy. Ito ang nagdadagdag ng
-- size limit at ng SELECT policy, at ginagawang ligtas i-run muli.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang 0011.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit)
  values ('payment-proofs', 'payment-proofs', false, 5242880)
  on conflict (id) do update
    set public = false,
        file_size_limit = 5242880;

  execute $sql$drop policy if exists "proofs_upload_own" on storage.objects$sql$;
  execute $sql$
    create policy "proofs_upload_own" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'payment-proofs'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;

  execute $sql$drop policy if exists "proofs_read_own" on storage.objects$sql$;
  execute $sql$
    create policy "proofs_read_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'payment-proofs'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;
end;
$$;
