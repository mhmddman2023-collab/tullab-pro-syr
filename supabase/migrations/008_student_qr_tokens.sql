-- TULLAB PRO | طلاب برو
-- Migration 008: Dedicated Student QR Tokens & Merchant Verification RPC
--
-- IMPORTANT:
-- * 100% ADDITIVE & ISOLATED migration for MANUAL review and execution.
-- * Do NOT run automatically. Execute manually in the Supabase SQL Editor.
-- * Does NOT modify any existing table, column, trigger, RLS policy, or RPC.
-- * Never stores raw QR tokens — only SHA-256 hex digests (token_hash).
-- * Compatible with merchant portal `process-invoice` Edge Function contract:
--     env var:   STUDENT_QR_VERIFY_RPC = verify_student_qr_token
--     parameter: p_qr_token (text)
--     result:    student_user_id (uuid) via TABLE (student_user_id uuid)
--
-- Prerequisites: pgcrypto extension (enabled in Migration 001), public.profiles table.

-- Ensure pgcrypto is available for SHA-256 digest (idempotent)
create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. Dedicated table: public.student_qr_tokens
-- =============================================================================
create table if not exists public.student_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  student_user_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  is_active boolean not null default true,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_reason text,
  created_at timestamptz not null default now(),
  last_verified_at timestamptz,
  constraint chk_student_qr_active_not_revoked check (not is_active or revoked_at is null)
);

-- Enforce at most one active, non-revoked QR token per student at any moment.
create unique index if not exists idx_student_qr_tokens_one_active_per_student
  on public.student_qr_tokens (student_user_id)
  where is_active = true and revoked_at is null;

-- Fast lookup index for merchant verification.
create index if not exists idx_student_qr_tokens_active_hash
  on public.student_qr_tokens (token_hash)
  where is_active = true and revoked_at is null;

-- Audit/lifecycle lookup per student.
create index if not exists idx_student_qr_tokens_student_created
  on public.student_qr_tokens (student_user_id, created_at desc);

-- =============================================================================
-- 2. Strict Row Level Security (no direct client access to tokens or hashes)
-- =============================================================================
alter table public.student_qr_tokens enable row level security;

revoke all on table public.student_qr_tokens from public, anon, authenticated;
grant select, insert, update, delete on table public.student_qr_tokens to service_role;

-- Explicit deny-all posture for anon/authenticated (service_role bypasses RLS).
-- Students obtain/rotate/revoke their QR exclusively via the authenticated
-- `student-qr-token` Edge Function, which verifies the caller's JWT.

-- =============================================================================
-- 3. Atomic Token Rotation RPC (service_role ONLY)
--    Called exclusively by the `student-qr-token` Edge Function.
--    Atomically revokes any prior active token for the student and stores
--    only the SHA-256 hash of the newly generated CSPRNG token.
-- =============================================================================
create or replace function public.rotate_student_qr_token(
  p_student_user_id uuid,
  p_token_hash text,
  p_expires_at timestamptz default null,
  p_revoked_reason text default 'rotated'
)
returns table (
  token_id uuid,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_hash text := lower(trim(coalesce(p_token_hash, '')));
  v_reason text := left(coalesce(nullif(trim(p_revoked_reason), ''), 'rotated'), 64);
begin
  if p_student_user_id is null then
    raise exception 'student_user_id is required';
  end if;

  if v_clean_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid token hash format';
  end if;

  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'expires_at must be in the future';
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = p_student_user_id
  ) then
    raise exception 'Student profile not found';
  end if;

  -- Serialize concurrent rotations for the same student within this transaction.
  perform pg_advisory_xact_lock(hashtextextended(p_student_user_id::text, 0));

  update public.student_qr_tokens t
     set is_active = false,
         revoked_at = now(),
         revoked_reason = v_reason
   where t.student_user_id = p_student_user_id
     and t.is_active = true
     and t.revoked_at is null;

  return query
  insert into public.student_qr_tokens (
    student_user_id,
    token_hash,
    is_active,
    expires_at
  )
  values (
    p_student_user_id,
    v_clean_hash,
    true,
    p_expires_at
  )
  returning id as token_id,
            public.student_qr_tokens.created_at,
            public.student_qr_tokens.expires_at;
end;
$$;

revoke all on function public.rotate_student_qr_token(uuid, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.rotate_student_qr_token(uuid, text, timestamptz, text) to service_role;

-- =============================================================================
-- 4. Merchant Verification RPC (service_role ONLY)
--    Contract expected by merchant portal `process-invoice` Edge Function:
--      STUDENT_QR_VERIFY_RPC = verify_student_qr_token
--      parameter: p_qr_token (text)
--      result:    student_user_id (uuid)
--
--    Returns:
--      * 1 row  [{ "student_user_id": "<uuid>" }] when valid & active
--      * 0 rows [] when invalid, malformed, expired, revoked, or unverified
-- =============================================================================
create or replace function public.verify_student_qr_token(
  p_qr_token text
)
returns table (
  student_user_id uuid
)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text := trim(coalesce(p_qr_token, ''));
  v_hash text;
begin
  -- Strictly validate token format (prefix TPQR_ + 32-byte base64url = 48 chars).
  -- Immediately rejects empty values, referral codes (TP-...), UUIDs, and malformed strings.
  if v_token !~ '^TPQR_[A-Za-z0-9_-]{43}$' then
    return;
  end if;

  -- Compute SHA-256 hex digest using pgcrypto.
  v_hash := encode(digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex');

  return query
  update public.student_qr_tokens t
     set last_verified_at = now()
    from public.profiles p
   where t.student_user_id = p.id
     and t.token_hash = v_hash
     and t.is_active = true
     and t.revoked_at is null
     and (t.expires_at is null or t.expires_at > now())
     and p.is_verified = true
  returning t.student_user_id;
end;
$$;

revoke all on function public.verify_student_qr_token(text) from public, anon, authenticated;
grant execute on function public.verify_student_qr_token(text) to service_role;
