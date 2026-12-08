-- ---------------------------------------------------------------------------
-- Larawan ng bawat sangkap (0017)
--
-- Isang larawan kada ingredient — hindi kada scan. Kaya:
--   * isang beses lang ang gastos sa image generation
--   * agad ang page load (URL lang ang binabasa)
--   * pareho lagi ang itsura ng parehong sangkap
--
-- Ang mga larawan ay unbranded at walang text, kaya hindi nagpapanggap na
-- totoong produkto. Ang `source` ay nakalaan na para sa totoong produkto
-- (product_name / buy_url / price_php) kapag dumating ang Option B.
-- ---------------------------------------------------------------------------

create table if not exists public.ingredient_media (
  slug text primary key,
  ingredient text not null,
  image_path text,
  alt text,
  source text not null default 'generated',
  product_name text,
  buy_url text,
  price_php integer,
  updated_at timestamptz not null default now()
);

alter table public.ingredient_media enable row level security;

drop policy if exists ingredient_media_read on public.ingredient_media;
create policy ingredient_media_read on public.ingredient_media
  for select to authenticated
  using (true);

grant select on table public.ingredient_media to authenticated;
grant select, insert, update, delete on table public.ingredient_media to service_role;

-- ---------------------------------------------------------------------------
-- Storage bucket
--
-- Public ang bucket dahil marketing art lang ito — walang personal data.
-- Sa public bucket, direktang URL ang gamit, walang signing.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.schemata where schema_name = 'storage'
  ) then
    raise notice 'Walang storage schema — laktawan ang bucket.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'ingredient-art',
    'ingredient-art',
    true,
    5242880,
    array['image/png', 'image/jpeg', 'image/webp']
  )
  on conflict (id) do update
    set public = true,
        file_size_limit = 5242880,
        allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

  execute $sql$drop policy if exists "ingredient_art_read" on storage.objects$sql$;
  execute $sql$
    create policy "ingredient_art_read" on storage.objects
      for select to public
      using (bucket_id = 'ingredient-art')
  $sql$;
end;
$$;
