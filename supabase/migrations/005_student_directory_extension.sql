-- TULLAB PRO | طلاب برو
-- Migration 005: Unified Student Directory Extension (Additive, Non-Destructive)
-- Extends the existing canonical `public.businesses` table and `public.offer_category` enum
-- so Student Directory listings share ONE canonical record with Offers — zero duplicate tables.
--
-- IMPORTANT: Review and execute manually in the Supabase SQL Editor.
-- This file is NOT executed automatically by the application.

-- 1. Add missing Student Directory categories to the existing canonical enum
--    Note: ALTER TYPE ... ADD VALUE cannot run inside some transaction wrappers in older Postgres.
--    Supabase SQL Editor runs statements cleanly with IF NOT EXISTS.
alter type public.offer_category add value if not exists 'stores';
alter type public.offer_category add value if not exists 'hotels';

-- 2. Extend the existing canonical `public.businesses` table with directory fields
alter table public.businesses
  add column if not exists description_ar text,
  add column if not exists description_en text,
  add column if not exists cover_image_url text,
  add column if not exists maps_url text,
  add column if not exists whatsapp_url text,
  add column if not exists website_url text,
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists display_order integer not null default 0,
  add column if not exists featured_offer_id uuid references public.offers(id) on delete set null;

-- 3. Optional safety checks (only safe URL schemes when provided)
do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_businesses_maps_url_safe'
  ) then
    alter table public.businesses
      add constraint chk_businesses_maps_url_safe
      check (maps_url is null or maps_url ~* '^https?://');
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_businesses_website_url_safe'
  ) then
    alter table public.businesses
      add constraint chk_businesses_website_url_safe
      check (website_url is null or website_url ~* '^https?://');
  end if;
end $$;

do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_businesses_whatsapp_url_safe'
  ) then
    alter table public.businesses
      add constraint chk_businesses_whatsapp_url_safe
      check (whatsapp_url is null or whatsapp_url ~* '^(https?://|tel:)');
  end if;
end $$;

-- 4. Index for ordered public directory browsing
create index if not exists idx_businesses_directory_order
  on public.businesses(is_active, is_verified, display_order asc, created_at desc);

create index if not exists idx_businesses_featured_offer
  on public.businesses(featured_offer_id)
  where featured_offer_id is not null;

-- 5. Existing RLS policies on `public.businesses` already enforce:
--    - "businesses_public_read_verified": public/students see only (is_active = true and is_verified = true)
--    - "businesses_admin_manage": only public.is_admin() can insert/update/delete
--    No existing RLS policies are modified or weakened.

-- 6. Storage bucket for Student Directory logos and cover images (public read, admin-only write)
insert into storage.buckets (id, name, public)
  values ('directory-media', 'directory-media', true)
  on conflict (id) do nothing;

drop policy if exists "directory_media_public_read" on storage.objects;
create policy "directory_media_public_read" on storage.objects
  for select using (bucket_id = 'directory-media');

drop policy if exists "directory_media_admin_insert" on storage.objects;
create policy "directory_media_admin_insert" on storage.objects
  for insert with check (bucket_id = 'directory-media' and public.is_admin());

drop policy if exists "directory_media_admin_update" on storage.objects;
create policy "directory_media_admin_update" on storage.objects
  for update using (bucket_id = 'directory-media' and public.is_admin())
  with check (bucket_id = 'directory-media' and public.is_admin());

drop policy if exists "directory_media_admin_delete" on storage.objects;
create policy "directory_media_admin_delete" on storage.objects
  for delete using (bucket_id = 'directory-media' and public.is_admin());
