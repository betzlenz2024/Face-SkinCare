-- Private storage for the original front-facing photo attached to OpenAI reports.
-- Files live at <user_id>/<scan_id>/front.<ext>; no scan pixels are stored in report JSON.
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang 0023.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('scan-images', 'scan-images', false, 2500000, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update
    set public = false,
        file_size_limit = 2500000,
        allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

  execute $sql$drop policy if exists "scan_images_upload_own" on storage.objects$sql$;
  execute $sql$
    create policy "scan_images_upload_own" on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'scan-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;

  execute $sql$drop policy if exists "scan_images_read_own" on storage.objects$sql$;
  execute $sql$
    create policy "scan_images_read_own" on storage.objects
      for select to authenticated
      using (
        bucket_id = 'scan-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;

  execute $sql$drop policy if exists "scan_images_delete_own" on storage.objects$sql$;
  execute $sql$
    create policy "scan_images_delete_own" on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'scan-images'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
  $sql$;
end;
$$;
