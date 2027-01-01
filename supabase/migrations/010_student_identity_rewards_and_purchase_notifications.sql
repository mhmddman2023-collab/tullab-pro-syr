-- TULLAB PRO | طلاب برو
-- Migration 010: Permanent TULLAB PRO ID, Referral Rewards (+2),
--                Additive Purchase-Reward & Notification Schema, & Realtime (STEP 2 OF 2)
--
-- PREREQUISITE:
-- * Execute and commit Migration 009 (`009_extend_reward_and_notification_enums.sql`)
--   FIRST before executing this file.
--
-- IMPORTANT:
-- * Additive, non-destructive migration for MANUAL review and execution in the
--   Supabase SQL Editor. DO NOT execute automatically.
-- * Does NOT alter historical referrals, historical points_transactions, or
--   existing points balances.
-- * Does NOT modify existing RLS policies, Storage policies, `handle_new_auth_user()`,
--   `protect_profile_fields()`, or the Student QR token system
--   (`008_student_qr_tokens.sql` / `student-qr-token`).
--
-- AUTHORITATIVE PURCHASE REWARD NOTE (INTENTIONALLY OMITTED HERE):
-- * This Student App repository does NOT contain the Merchant Portal's persisted
--   invoice table schema or `process-invoice` source code.
-- * To prevent deploying a reward RPC that trusts caller-supplied student IDs,
--   statuses, or financial amounts, NO purchase-reward issuance RPC is created
--   in this migration.
-- * Once the authoritative Merchant Portal invoice table/columns are confirmed,
--   a follow-up Migration 011 will add a `service_role`-ONLY RPC that locks and
--   reads the saved invoice row directly before awarding EXACTLY 3 points once
--   and writing the deduplicated persistent SYP notification (formatted in
--   `Asia/Damascus` local time, stored as UTC `timestamptz`).

-- Ensure pgcrypto is available for gen_random_bytes (already enabled in Migration 001)
create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. Permanent Unique TULLAB PRO Student ID (`TPR-` + 12 uppercase hex chars)
--    Completely separate from `referral_code` (`TP-...`) and QR tokens (`TPQR_...`).
-- =============================================================================
alter table public.profiles
  add column if not exists tullab_pro_id text;

create or replace function public.generate_tullab_pro_id()
returns text
language plpgsql
set search_path = public, extensions
as $$
declare
  v_id text;
begin
  loop
    v_id := 'TPR-' || upper(encode(gen_random_bytes(6), 'hex'));
    exit when not exists (
      select 1 from public.profiles p where p.tullab_pro_id = v_id
    );
  end loop;
  return v_id;
end;
$$;

revoke all on function public.generate_tullab_pro_id() from public, anon, authenticated;
grant execute on function public.generate_tullab_pro_id() to service_role;

-- Auto-assign on INSERT (leaves existing `handle_new_auth_user()` untouched).
-- Created BEFORE backfill & SET NOT NULL to eliminate the first-run concurrent-insert window.
-- SECURITY DEFINER with explicit search_path guarantees `gen_random_bytes` and
-- `generate_tullab_pro_id()` succeed regardless of caller role.
create or replace function public.assign_tullab_pro_id()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if new.tullab_pro_id is null or trim(new.tullab_pro_id) = '' then
    new.tullab_pro_id := public.generate_tullab_pro_id();
  else
    new.tullab_pro_id := upper(trim(new.tullab_pro_id));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_tullab_pro_id on public.profiles;
create trigger trg_assign_tullab_pro_id
  before insert on public.profiles
  for each row execute function public.assign_tullab_pro_id();

-- Backfill any existing profiles without a permanent ID
update public.profiles
   set tullab_pro_id = public.generate_tullab_pro_id()
 where tullab_pro_id is null or trim(tullab_pro_id) = '';

alter table public.profiles
  alter column tullab_pro_id set not null;

-- Enforce format & uniqueness at database level
do $$ begin
  alter table public.profiles
    add constraint chk_profiles_tullab_pro_id_format
    check (tullab_pro_id ~ '^TPR-[0-9A-F]{12}$');
exception when duplicate_object then null; end $$;

create unique index if not exists idx_profiles_tullab_pro_id
  on public.profiles (tullab_pro_id);

-- Make `tullab_pro_id` permanently immutable on UPDATE (leaves `protect_profile_fields()` untouched).
-- Unconditionally blocks changes for all roles and RPCs so an issued ID never changes.
create or replace function public.protect_tullab_pro_id()
returns trigger
language plpgsql
as $$
begin
  if new.tullab_pro_id is distinct from old.tullab_pro_id then
    raise exception 'Forbidden: tullab_pro_id is permanent and cannot be modified';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_tullab_pro_id on public.profiles;
create trigger trg_protect_tullab_pro_id
  before update on public.profiles
  for each row execute function public.protect_tullab_pro_id();

-- =============================================================================
-- 2. Additive Purchase Metadata & Idempotency Index on `public.points_transactions`
--    (Read-only for owners/admins via existing RLS; no client write policy exists.)
-- =============================================================================
alter table public.points_transactions
  add column if not exists merchant_name text,
  add column if not exists invoice_reference text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- Guarantee at most ONE purchase_reward transaction per invoice reference (case/space-insensitive)
create unique index if not exists idx_points_tx_unique_purchase_invoice
  on public.points_transactions (tx_type, upper(trim(invoice_reference)))
  where tx_type = 'purchase_reward' and invoice_reference is not null;

-- Require a non-empty invoice reference on every purchase_reward row
do $$ begin
  alter table public.points_transactions
    add constraint chk_points_tx_purchase_invoice_nonempty
    check (
      tx_type <> 'purchase_reward'
      or (invoice_reference is not null and trim(invoice_reference) <> '')
    );
exception when duplicate_object then null; end $$;

-- =============================================================================
-- 3. Additive Metadata & Deduplication Index on `public.notifications`
--    (No client INSERT policy exists; updates remain limited to own read status.)
-- =============================================================================
alter table public.notifications
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists dedupe_key text;

-- Guarantee at most ONE persistent notification per (user_id, dedupe_key)
create unique index if not exists idx_notifications_unique_dedupe
  on public.notifications (user_id, dedupe_key)
  where user_id is not null and dedupe_key is not null;

-- Restrict non-staff client UPDATEs on `public.notifications` strictly to `is_read`
-- (protects notification content, metadata, and dedupe_key under existing RLS policy).
create or replace function public.protect_notification_fields()
returns trigger
language plpgsql
as $$
begin
  if current_setting('role', true) = 'service_role'
     or current_setting('app.privileged_rpc', true) = 'true'
     or public.is_staff() then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.notification_type is distinct from old.notification_type
     or new.title_ar is distinct from old.title_ar
     or new.title_en is distinct from old.title_en
     or new.body_ar is distinct from old.body_ar
     or new.body_en is distinct from old.body_en
     or new.action_route is distinct from old.action_route
     or new.metadata is distinct from old.metadata
     or new.dedupe_key is distinct from old.dedupe_key
     or new.created_at is distinct from old.created_at then
    raise exception 'Forbidden: students may only update notification read status';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_notification_fields on public.notifications;
create trigger trg_protect_notification_fields
  before update on public.notifications
  for each row execute function public.protect_notification_fields();

-- =============================================================================
-- 4. Update Referral Reward Rule: 25 points -> EXACTLY 2 points
--    * Applies to NEW qualifying referrals only.
--    * Does NOT retroactively modify historical referrals or transactions.
--    * Preserves 100% of Migration 006's checks, row lock, and status rules.
--    * Additional hardening:
--      - Checks `v_ref_inserted > 0` before writing `points_transactions` so a
--        conflicting `referrals` row can never emit a reward transaction.
--      - Resets `app.privileged_rpc` to `'false'` after privileged writes.
--      - Revokes EXECUTE from `public, anon`; grants only to `authenticated`.
--      - Deduplicates referral reward notification per referred user (privacy-safe).
-- =============================================================================
create or replace function public.apply_referral_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_referrer_id uuid;
  v_existing_referred_by uuid;
  v_is_verified boolean;
  v_reward constant integer := 2;
  v_ref_inserted integer := 0;
  v_tx_inserted integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select referred_by, is_verified
    into v_existing_referred_by, v_is_verified
    from public.profiles
   where id = v_user_id
   for update;

  if not coalesce(v_is_verified, false) then
    raise exception 'Email verification required';
  end if;

  if v_existing_referred_by is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_referred');
  end if;

  select id into v_referrer_id
    from public.profiles
   where upper(referral_code) = upper(trim(coalesce(p_code, '')));

  if v_referrer_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
  end if;

  if v_referrer_id = v_user_id then
    return jsonb_build_object('ok', false, 'reason', 'self_referral');
  end if;

  perform set_config('app.privileged_rpc', 'true', true);

  -- 1. Claim the unique referral slot FIRST (prevents overwriting referred_by on conflict)
  insert into public.referrals (
    referrer_id, referred_id, status, reward_points, verified_at, rewarded_at
  )
  values (
    v_referrer_id, v_user_id, 'rewarded', v_reward, now(), now()
  )
  on conflict (referred_id) do nothing;

  get diagnostics v_ref_inserted = row_count;

  if v_ref_inserted = 0 then
    perform set_config('app.privileged_rpc', 'false', true);
    return jsonb_build_object('ok', false, 'reason', 'already_referred');
  end if;

  -- 2. Link referred_by only after referral slot is confirmed
  update public.profiles
     set referred_by = v_referrer_id
   where id = v_user_id;

  -- 3. Insert ledger reward matching idx_points_tx_unique_ref exactly; roll back on anomaly
  insert into public.points_transactions (
    user_id, tx_type, amount, description_ar, description_en, reference_type, reference_id
  )
  values (
    v_referrer_id,
    'referral_bonus',
    v_reward,
    'مكافأة إحالة ناجحة (+2 نقطة)',
    'Successful referral reward (+2 points)',
    'referral',
    v_user_id
  )
  on conflict (user_id, tx_type, reference_id)
    where reference_id is not null
  do nothing;

  get diagnostics v_tx_inserted = row_count;

  if v_tx_inserted = 0 then
    raise exception 'Referral reward transaction conflict; rolling back';
  end if;

  -- 4. Increment referrer balance and insert privacy-safe deduplicated notification
  update public.profiles
     set points_balance = points_balance + v_reward
   where id = v_referrer_id;

  insert into public.notifications (
    user_id, notification_type, title_ar, title_en, body_ar, body_en, action_route, dedupe_key
  )
  values (
    v_referrer_id,
    'reward',
    'مكافأة إحالة جديدة',
    'New referral reward',
    'تمت إحالة طالب جديد بنجاح وأُضيفت نقطتان (+2) إلى رصيدك.',
    'A referred student joined successfully and 2 points were added to your balance.',
    'rewards',
    'referral:' || v_user_id::text
  )
  on conflict (user_id, dedupe_key)
    where user_id is not null and dedupe_key is not null
  do nothing;

  perform set_config('app.privileged_rpc', 'false', true);

  return jsonb_build_object('ok', true, 'reward_points', v_reward);
end;
$$;

revoke all on function public.apply_referral_code(text) from public, anon;
grant execute on function public.apply_referral_code(text) to authenticated;

-- =============================================================================
-- 5. Enable Supabase Realtime on `profiles` and `points_transactions`
--    (Both remain strictly protected by existing owner-only SELECT RLS policies.)
-- =============================================================================
do $$ begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.points_transactions;
exception when duplicate_object then null; when undefined_object then null; end $$;
