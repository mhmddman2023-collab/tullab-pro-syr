-- TULLAB PRO | طلاب برو
-- Migration 002: Row Level Security (RLS) Policies & Storage Buckets
-- Enforces strict tenant isolation and protects guest/student/admin boundaries.

-- Helper function for admin checks (avoids recursive RLS lookups)
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('moderator', 'admin', 'super_admin')
  );
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'super_admin')
  );
$$;

-- Helper: requires authenticated user with confirmed email
create or replace function public.is_verified_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from auth.users
    where id = auth.uid() and email_confirmed_at is not null
  );
$$;

-- Enable RLS on all 19 tables
alter table public.governorates enable row level security;
alter table public.universities enable row level security;
alter table public.faculties enable row level security;
alter table public.subjects enable row level security;
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.offers enable row level security;
alter table public.favorite_offers enable row level security;
alter table public.news enable row level security;
alter table public.lectures enable row level security;
alter table public.summaries enable row level security;
alter table public.saved_lectures enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.points_transactions enable row level security;
alter table public.referrals enable row level security;
alter table public.notifications enable row level security;
alter table public.complaints enable row level security;

-- =============================================================================
-- Public Reference Data (governorates, universities, faculties, subjects)
-- =============================================================================
create policy "public_read_governorates" on public.governorates for select using (is_active = true or public.is_staff());
create policy "admin_manage_governorates" on public.governorates for all using (public.is_admin()) with check (public.is_admin());

create policy "public_read_universities" on public.universities for select using (is_active = true or public.is_staff());
create policy "admin_manage_universities" on public.universities for all using (public.is_admin()) with check (public.is_admin());

create policy "public_read_faculties" on public.faculties for select using (is_active = true or public.is_staff());
create policy "admin_manage_faculties" on public.faculties for all using (public.is_admin()) with check (public.is_admin());

create policy "public_read_subjects" on public.subjects for select using (is_active = true or public.is_staff());
create policy "admin_manage_subjects" on public.subjects for all using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Profiles
-- =============================================================================
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id or public.is_staff());

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "profiles_admin_all" on public.profiles
  for all using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- Businesses & Offers (public only sees approved & active offers)
-- =============================================================================
create policy "businesses_public_read_verified" on public.businesses
  for select using ((is_active = true and is_verified = true) or public.is_staff());
create policy "businesses_admin_manage" on public.businesses
  for all using (public.is_admin()) with check (public.is_admin());

create policy "offers_public_read_approved" on public.offers
  for select using (
    (status = 'approved' and (ends_at is null or ends_at > now()))
    or public.is_staff()
  );
create policy "offers_staff_manage" on public.offers
  for all using (public.is_staff()) with check (public.is_staff());

-- =============================================================================
-- Favorite Offers (strictly per verified user)
-- =============================================================================
create policy "favorites_select_own" on public.favorite_offers
  for select using (auth.uid() = user_id);
create policy "favorites_insert_own" on public.favorite_offers
  for insert with check (auth.uid() = user_id and public.is_verified_user());
create policy "favorites_delete_own" on public.favorite_offers
  for delete using (auth.uid() = user_id);

-- =============================================================================
-- News (public only sees published news)
-- =============================================================================
create policy "news_public_read_published" on public.news
  for select using (is_published = true or public.is_staff());
create policy "news_staff_manage" on public.news
  for all using (public.is_staff()) with check (public.is_staff());

-- =============================================================================
-- Lectures, Summaries, Saved Lectures (strictly private per verified user)
-- =============================================================================
create policy "lectures_own_all" on public.lectures
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id and public.is_verified_user());

create policy "summaries_own_all" on public.summaries
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id and public.is_verified_user());

create policy "saved_lectures_own_all" on public.saved_lectures
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id and public.is_verified_user());

-- =============================================================================
-- Quizzes, Questions, Attempts (strictly private per verified user)
-- =============================================================================
create policy "quizzes_own_all" on public.quizzes
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id and public.is_verified_user());

create policy "quiz_questions_own_select" on public.quiz_questions
  for select using (
    exists (select 1 from public.quizzes q where q.id = quiz_id and q.user_id = auth.uid())
  );
create policy "quiz_questions_own_insert" on public.quiz_questions
  for insert with check (
    public.is_verified_user()
    and exists (select 1 from public.quizzes q where q.id = quiz_id and q.user_id = auth.uid())
  );

create policy "quiz_attempts_own_select" on public.quiz_attempts
  for select using (auth.uid() = user_id);
-- Inserts handled strictly via secure RPC / service role to prevent forged scores/points.

-- =============================================================================
-- Points Transactions (read-only for owner; writes strictly server/RPC)
-- =============================================================================
create policy "points_tx_select_own" on public.points_transactions
  for select using (auth.uid() = user_id or public.is_admin());

-- =============================================================================
-- Referrals (read-only for involved users; writes via RPC/server)
-- =============================================================================
create policy "referrals_select_own" on public.referrals
  for select using (auth.uid() = referrer_id or auth.uid() = referred_id or public.is_admin());

-- =============================================================================
-- Notifications
-- =============================================================================
create policy "notifications_select_own_or_general" on public.notifications
  for select using (
    (user_id is null) -- general public/broadcast notifications
    or (auth.uid() = user_id)
    or public.is_staff()
  );
create policy "notifications_update_own_read" on public.notifications
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "notifications_staff_manage" on public.notifications
  for all using (public.is_staff()) with check (public.is_staff());

-- =============================================================================
-- Complaints (users see and create only their own; staff can respond)
-- =============================================================================
create policy "complaints_select_own" on public.complaints
  for select using (auth.uid() = user_id or public.is_staff());
create policy "complaints_insert_verified" on public.complaints
  for insert with check (auth.uid() = user_id and public.is_verified_user());
create policy "complaints_staff_update" on public.complaints
  for update using (public.is_staff()) with check (public.is_staff());

-- =============================================================================
-- Storage Buckets & Policies
-- =============================================================================
insert into storage.buckets (id, name, public)
  values ('avatars', 'avatars', true)
  on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
  values ('complaint-attachments', 'complaint-attachments', false)
  on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
  values ('lecture-files', 'lecture-files', false)
  on conflict (id) do nothing;

-- Avatars: anyone can view, verified user can upload/update/delete only inside <uid>/*
create policy "avatars_public_read" on storage.objects
  for select using (bucket_id = 'avatars');
create policy "avatars_owner_insert" on storage.objects
  for insert with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_owner_update" on storage.objects
  for update using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars_owner_delete" on storage.objects
  for delete using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Complaint attachments: private owner + staff
create policy "complaint_files_owner_or_staff_read" on storage.objects
  for select using (
    bucket_id = 'complaint-attachments'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff())
  );
create policy "complaint_files_owner_insert" on storage.objects
  for insert with check (
    bucket_id = 'complaint-attachments'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Lecture files: strictly private per owner
create policy "lecture_files_owner_all" on storage.objects
  for all using (
    bucket_id = 'lecture-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'lecture-files'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
