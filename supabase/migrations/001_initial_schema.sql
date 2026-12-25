-- TULLAB PRO | طلاب برو
-- Migration 001: Core Database Schema (19 Tables)
-- Platform: Supabase (PostgreSQL 15+)
-- Note: Safe, idempotent migration. Uses UUID primary keys, strict constraints, and indexes.

create extension if not exists "pgcrypto";

-- =============================================================================
-- Enums
-- =============================================================================
do $$ begin
  create type public.user_role as enum ('student', 'moderator', 'admin', 'super_admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.offer_category as enum ('restaurants', 'cafes', 'bookstores', 'stationery', 'institutes', 'services');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.offer_status as enum ('draft', 'pending_review', 'approved', 'rejected', 'expired', 'archived');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.news_category as enum ('universities', 'announcements', 'education', 'scholarships', 'important', 'app_updates');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.point_tx_type as enum ('quiz_reward', 'referral_bonus', 'campaign_bonus', 'redemption', 'admin_adjustment');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.referral_status as enum ('pending', 'verified', 'rewarded', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_type as enum ('personal', 'general', 'offer', 'news', 'reward', 'complaint');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.complaint_status as enum ('submitted', 'in_review', 'resolved', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.difficulty_level as enum ('easy', 'medium', 'hard');
exception when duplicate_object then null; end $$;

-- =============================================================================
-- 1. governorates
-- =============================================================================
create table if not exists public.governorates (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name_ar text not null,
  name_en text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 2. universities
-- =============================================================================
create table if not exists public.universities (
  id uuid primary key default gen_random_uuid(),
  governorate_id uuid references public.governorates(id) on delete set null,
  code text unique not null,
  name_ar text not null,
  name_en text not null,
  institution_type text not null default 'public_university' check (institution_type in ('public_university', 'virtual_university', 'higher_institute', 'private_university', 'other')),
  is_virtual boolean not null default false,
  website_url text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_universities_governorate on public.universities(governorate_id);

-- =============================================================================
-- 3. faculties
-- =============================================================================
create table if not exists public.faculties (
  id uuid primary key default gen_random_uuid(),
  university_id uuid references public.universities(id) on delete cascade,
  name_ar text not null,
  name_en text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_faculties_university on public.faculties(university_id);

-- =============================================================================
-- 4. subjects
-- =============================================================================
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  faculty_id uuid references public.faculties(id) on delete set null,
  name_ar text not null,
  name_en text not null,
  academic_year integer check (academic_year between 1 and 7),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_subjects_faculty on public.subjects(faculty_id);

-- =============================================================================
-- 5. profiles (linked 1:1 with auth.users)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text unique not null,
  phone text,
  avatar_url text,
  governorate_id uuid references public.governorates(id) on delete set null,
  university_id uuid references public.universities(id) on delete set null,
  custom_university text,
  faculty_id uuid references public.faculties(id) on delete set null,
  major text,
  role public.user_role not null default 'student',
  points_balance integer not null default 0 check (points_balance >= 0),
  referral_code text unique not null,
  referred_by uuid references public.profiles(id) on delete set null,
  is_verified boolean not null default false,
  preferred_lang text not null default 'ar' check (preferred_lang in ('ar', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_governorate on public.profiles(governorate_id);
create index if not exists idx_profiles_university on public.profiles(university_id);
create index if not exists idx_profiles_referral_code on public.profiles(referral_code);

-- =============================================================================
-- 6. businesses
-- =============================================================================
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name_ar text not null,
  name_en text,
  category public.offer_category not null,
  governorate_id uuid references public.governorates(id) on delete set null,
  address_ar text,
  address_en text,
  phone text,
  logo_url text,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  is_verified boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_businesses_governorate on public.businesses(governorate_id);
create index if not exists idx_businesses_category on public.businesses(category);

-- =============================================================================
-- 7. offers
-- =============================================================================
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  governorate_id uuid references public.governorates(id) on delete set null,
  category public.offer_category not null,
  title_ar text not null,
  title_en text,
  description_ar text not null,
  description_en text,
  discount_label text not null,
  how_to_redeem_ar text not null,
  how_to_redeem_en text,
  address_ar text,
  image_url text,
  is_featured boolean not null default false,
  status public.offer_status not null default 'pending_review',
  starts_at timestamptz,
  ends_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_offers_status on public.offers(status);
create index if not exists idx_offers_category on public.offers(category);
create index if not exists idx_offers_governorate on public.offers(governorate_id);
create index if not exists idx_offers_featured on public.offers(is_featured) where status = 'approved';

-- =============================================================================
-- 8. favorite_offers
-- =============================================================================
create table if not exists public.favorite_offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  offer_id uuid not null references public.offers(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id, offer_id)
);

create index if not exists idx_favorite_offers_user on public.favorite_offers(user_id);

-- =============================================================================
-- 9. news
-- =============================================================================
create table if not exists public.news (
  id uuid primary key default gen_random_uuid(),
  title_ar text not null,
  title_en text,
  summary_ar text,
  summary_en text,
  content_ar text not null,
  content_en text,
  category public.news_category not null default 'universities',
  cover_image_url text,
  university_id uuid references public.universities(id) on delete set null,
  governorate_id uuid references public.governorates(id) on delete set null,
  is_published boolean not null default false,
  is_featured boolean not null default false,
  published_at timestamptz,
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_news_published on public.news(is_published, published_at desc);
create index if not exists idx_news_category on public.news(category);

-- =============================================================================
-- 10. lectures
-- =============================================================================
create table if not exists public.lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  university_id uuid references public.universities(id) on delete set null,
  faculty_id uuid references public.faculties(id) on delete set null,
  subject_id uuid references public.subjects(id) on delete set null,
  custom_subject text,
  title text not null,
  language text not null default 'ar' check (language in ('ar', 'en', 'fr', 'mixed')),
  source_type text not null default 'text' check (source_type in ('text', 'pdf', 'image', 'camera')),
  raw_text text,
  storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lectures_user on public.lectures(user_id, created_at desc);

-- =============================================================================
-- 11. summaries
-- =============================================================================
create table if not exists public.summaries (
  id uuid primary key default gen_random_uuid(),
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  executive_summary text not null,
  key_ideas jsonb not null default '[]'::jsonb,
  sections jsonb not null default '[]'::jsonb,
  difficult_concepts jsonb not null default '[]'::jsonb,
  glossary jsonb not null default '[]'::jsonb,
  study_tips jsonb not null default '[]'::jsonb,
  practice_questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_summaries_user on public.summaries(user_id);
create index if not exists idx_summaries_lecture on public.summaries(lecture_id);

-- =============================================================================
-- 12. saved_lectures
-- =============================================================================
create table if not exists public.saved_lectures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lecture_id uuid not null references public.lectures(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id, lecture_id)
);

create index if not exists idx_saved_lectures_user on public.saved_lectures(user_id);

-- =============================================================================
-- 13. quizzes
-- =============================================================================
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  lecture_id uuid references public.lectures(id) on delete set null,
  title text not null,
  difficulty public.difficulty_level not null default 'medium',
  question_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_quizzes_user on public.quizzes(user_id, created_at desc);

-- =============================================================================
-- 14. quiz_questions
-- =============================================================================
create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question_text text not null,
  options jsonb not null,
  correct_option_index integer not null check (correct_option_index >= 0),
  explanation text,
  difficulty public.difficulty_level not null default 'medium',
  sort_order integer not null default 0
);

create index if not exists idx_quiz_questions_quiz on public.quiz_questions(quiz_id, sort_order);

-- =============================================================================
-- 15. quiz_attempts
-- =============================================================================
create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  score integer not null check (score >= 0),
  total_questions integer not null check (total_questions > 0),
  points_awarded integer not null default 0 check (points_awarded >= 0),
  completed_at timestamptz not null default now()
);

create index if not exists idx_quiz_attempts_user on public.quiz_attempts(user_id, completed_at desc);

-- =============================================================================
-- 16. points_transactions (immutable ledger; mutations via server/RPC only)
-- =============================================================================
create table if not exists public.points_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tx_type public.point_tx_type not null,
  amount integer not null,
  description_ar text not null,
  description_en text,
  reference_type text,
  reference_id uuid,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_points_tx_user on public.points_transactions(user_id, created_at desc);
create unique index if not exists idx_points_tx_unique_ref on public.points_transactions(user_id, tx_type, reference_id) where reference_id is not null;

-- =============================================================================
-- 17. referrals
-- =============================================================================
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  referred_id uuid not null unique references public.profiles(id) on delete cascade,
  status public.referral_status not null default 'pending',
  reward_points integer not null default 0,
  verified_at timestamptz,
  rewarded_at timestamptz,
  created_at timestamptz not null default now(),
  check (referrer_id <> referred_id)
);

create index if not exists idx_referrals_referrer on public.referrals(referrer_id);

-- =============================================================================
-- 18. notifications
-- =============================================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade, -- null = broadcast general notification
  notification_type public.notification_type not null default 'personal',
  title_ar text not null,
  title_en text,
  body_ar text not null,
  body_en text,
  action_route text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications(user_id, created_at desc);
create index if not exists idx_notifications_general on public.notifications(notification_type, created_at desc) where user_id is null;

-- =============================================================================
-- 19. complaints
-- =============================================================================
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  reference_number text unique not null,
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null,
  governorate_id uuid references public.governorates(id) on delete set null,
  contact_phone text not null,
  category text not null,
  title text not null,
  details text not null,
  attachment_urls jsonb not null default '[]'::jsonb,
  status public.complaint_status not null default 'submitted',
  admin_response text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_complaints_user on public.complaints(user_id, created_at desc);
create index if not exists idx_complaints_ref on public.complaints(reference_number);

-- =============================================================================
-- Triggers & Safeguards
-- =============================================================================
create or replace function public.handle_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_businesses_updated_at on public.businesses;
create trigger trg_businesses_updated_at before update on public.businesses
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_offers_updated_at on public.offers;
create trigger trg_offers_updated_at before update on public.offers
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_news_updated_at on public.news;
create trigger trg_news_updated_at before update on public.news
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_lectures_updated_at on public.lectures;
create trigger trg_lectures_updated_at before update on public.lectures
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_complaints_updated_at on public.complaints;
create trigger trg_complaints_updated_at before update on public.complaints
  for each row execute function public.handle_updated_at();

-- Generate unique referral code
create or replace function public.generate_referral_code()
returns text language plpgsql as $$
declare
  v_code text;
begin
  loop
    v_code := 'TP-' || upper(substring(encode(gen_random_bytes(4), 'hex') from 1 for 6));
    exit when not exists (select 1 from public.profiles where referral_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Generate unique complaint reference number
create or replace function public.assign_complaint_reference()
returns trigger language plpgsql as $$
declare
  v_ref text;
begin
  if new.reference_number is null or new.reference_number = '' then
    loop
      v_ref := 'TP-' || to_char(now(), 'YYYY') || '-' || upper(substring(encode(gen_random_bytes(3), 'hex') from 1 for 6));
      exit when not exists (select 1 from public.complaints where reference_number = v_ref);
    end loop;
    new.reference_number := v_ref;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_complaints_reference on public.complaints;
create trigger trg_complaints_reference before insert on public.complaints
  for each row execute function public.assign_complaint_reference();

-- Prevent students from modifying protected profile fields directly
create or replace function public.protect_profile_fields()
returns trigger language plpgsql as $$
declare
  v_is_admin boolean;
begin
  if current_setting('role', true) = 'service_role' or current_setting('app.privileged_rpc', true) = 'true' then
    return new;
  end if;

  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'super_admin')
  ) into v_is_admin;

  if not coalesce(v_is_admin, false) then
    if new.role is distinct from old.role then
      raise exception 'Forbidden: cannot modify role';
    end if;
    if new.points_balance is distinct from old.points_balance then
      raise exception 'Forbidden: cannot modify points_balance';
    end if;
    if new.referral_code is distinct from old.referral_code then
      raise exception 'Forbidden: cannot modify referral_code';
    end if;
    if new.referred_by is distinct from old.referred_by then
      raise exception 'Forbidden: cannot modify referred_by';
    end if;
    if new.is_verified is distinct from old.is_verified then
      raise exception 'Forbidden: cannot modify is_verified';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_fields on public.profiles;
create trigger trg_protect_profile_fields before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- Auto-create profile row when a new auth user signs up via Supabase Auth
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_gov_id uuid;
  v_uni_id uuid;
begin
  begin
    v_gov_id := nullif(new.raw_user_meta_data->>'governorate_id', '')::uuid;
  exception when invalid_text_representation then
    v_gov_id := null;
  end;

  begin
    v_uni_id := nullif(new.raw_user_meta_data->>'university_id', '')::uuid;
  exception when invalid_text_representation then
    v_uni_id := null;
  end;

  insert into public.profiles (
    id,
    full_name,
    email,
    phone,
    governorate_id,
    university_id,
    custom_university,
    major,
    referral_code,
    is_verified
  ) values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    new.email,
    nullif(trim(new.raw_user_meta_data->>'phone'), ''),
    v_gov_id,
    v_uni_id,
    nullif(trim(new.raw_user_meta_data->>'custom_university'), ''),
    nullif(trim(new.raw_user_meta_data->>'major'), ''),
    public.generate_referral_code(),
    new.email_confirmed_at is not null
  )
  on conflict (id) do update set
    is_verified = (new.email_confirmed_at is not null),
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Sync email verification status when user confirms email
create or replace function public.handle_auth_user_verified()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    perform set_config('app.privileged_rpc', 'true', true);
    update public.profiles
      set is_verified = true, updated_at = now()
      where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_verified on auth.users;
create trigger on_auth_user_verified
  after update of email_confirmed_at on auth.users
  for each row execute function public.handle_auth_user_verified();
