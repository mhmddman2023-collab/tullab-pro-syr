-- TULLAB PRO | طلاب برو
-- Migration 007: Align Admin-Managed Content SELECT RLS & Enable Supabase Realtime
--
-- IMPORTANT: Safe, idempotent, additive/non-destructive migration for MANUAL review
-- and execution in the Supabase SQL Editor.
-- This file is NOT executed automatically by the application.
-- No data, rows, or tables are deleted or modified.
-- No INSERT/UPDATE/DELETE permissions are opened to regular users or guests.

-- =============================================================================
-- 1. Align public SELECT RLS policies with app visibility rules
--    (keeps drafts, unpublished news, unapproved/expired offers, inactive items,
--     and private user notifications strictly hidden from non-staff users).
-- =============================================================================

-- Reference data (governorates, universities, faculties, subjects)
drop policy if exists "public_read_governorates" on public.governorates;
create policy "public_read_governorates" on public.governorates
  for select using (is_active = true or public.is_staff());

drop policy if exists "public_read_universities" on public.universities;
create policy "public_read_universities" on public.universities
  for select using (is_active = true or public.is_staff());

drop policy if exists "public_read_faculties" on public.faculties;
create policy "public_read_faculties" on public.faculties
  for select using (is_active = true or public.is_staff());

drop policy if exists "public_read_subjects" on public.subjects;
create policy "public_read_subjects" on public.subjects
  for select using (is_active = true or public.is_staff());

-- Businesses (Student Directory + Offer partner join)
-- Aligned with migration 006: guests & students see active businesses (is_active = true);
-- verification status is shown visually via badges without hiding active listings.
drop policy if exists "businesses_public_read_verified" on public.businesses;
drop policy if exists "businesses_public_read_active" on public.businesses;
create policy "businesses_public_read_active" on public.businesses
  for select using (is_active = true or public.is_staff());

-- Offers (public sees only approved & non-expired offers; staff sees all)
drop policy if exists "offers_public_read_approved" on public.offers;
create policy "offers_public_read_approved" on public.offers
  for select using (
    (status = 'approved' and (ends_at is null or ends_at > now()))
    or public.is_staff()
  );

-- News & Scholarships (public sees only published items; staff sees all)
drop policy if exists "news_public_read_published" on public.news;
create policy "news_public_read_published" on public.news
  for select using (is_published = true or public.is_staff());

-- Notifications (broadcast notifications where user_id is null, owner, or staff)
drop policy if exists "notifications_select_own_or_general" on public.notifications;
create policy "notifications_select_own_or_general" on public.notifications
  for select using (
    (user_id is null)
    or (auth.uid() = user_id)
    or public.is_staff()
  );

-- =============================================================================
-- 2. Ensure public-read / admin-only-write policies for `directory-media` bucket
--    (idempotent safeguard in case migration 005 has not been executed yet)
-- =============================================================================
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

-- =============================================================================
-- 3. Enable Supabase Realtime publication for admin-managed content tables
--    so newly added/updated items appear live in the app without full reload.
--    Note: Realtime respects all RLS SELECT policies defined above.
-- =============================================================================
do $$ begin
  alter publication supabase_realtime add table public.governorates;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.universities;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.faculties;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.businesses;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.offers;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.news;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null; when undefined_object then null; end $$;
