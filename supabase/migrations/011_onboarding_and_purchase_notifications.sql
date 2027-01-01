-- TULLAB PRO | طلاب برو
-- Migration 011: Tutorial Persistence, Unread Index, & Authoritative QR Purchase Rewards (+3)
--                with Deduplicated Purchase Notifications (STEP 3 OF 3)
--
-- IMPORTANT:
-- * DO NOT EXECUTE AUTOMATICALLY. Prepared for manual review and execution in
--   the Supabase SQL Editor AFTER Migrations 009 and 010 are committed.
-- * Does NOT modify existing historical points balances, historical referral
--   rewards, existing RLS policies, Storage policies, discount calculations,
--   or the Student QR token system (`008_student_qr_tokens.sql`).
-- * Preserves Migration 010's exact 2-point referral reward rule (`apply_referral_code`).
--
-- PREREQUISITES:
-- * Migration 009 (`009_extend_reward_and_notification_enums.sql`) committed:
--     - public.point_tx_type     contains 'purchase_reward'
--     - public.notification_type contains 'purchase'
-- * Migration 010 (`010_student_identity_rewards_and_purchase_notifications.sql`) committed:
--     - public.points_transactions has merchant_name, invoice_reference, metadata,
--       idx_points_tx_unique_purchase_invoice, chk_points_tx_purchase_invoice_nonempty
--     - public.notifications has metadata, dedupe_key, idx_notifications_unique_dedupe,
--       trg_protect_notification_fields
--     - public.apply_referral_code(text) awards EXACTLY 2 points per qualifying referral
--
-- CRITICAL AUTHORITATIVE-SOURCE NOTICE:
-- * This Student App repository does NOT contain the Merchant Portal's
--   `public.merchant_invoices` table DDL or the deployed `process-invoice` Edge Function.
-- * Because caller-supplied student IDs, invoice references, amounts, or statuses
--   MUST NOT be trusted for awarding points, NO caller-parameterized reward RPC
--   is created in this file.
-- * Section 4 below contains the complete, hardened `service_role`-ONLY RPC
--   (`public.award_verified_merchant_invoice_reward(p_invoice_id uuid)`) and
--   optional atomic trigger template that lock and read the persisted
--   `public.merchant_invoices` row directly.
-- * Before uncommenting Section 4, run this read-only inspection query in the
--   Supabase SQL Editor to confirm the exact column names and confirmed status value:
--
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public'
--      and table_name   = 'merchant_invoices'
--    order by ordinal_position;

-- =============================================================================
-- 0. Remove any prior draft caller-parameterized notification-only RPC
--    (No-op if never executed; ensures no bypass/partial helper remains.)
-- =============================================================================
drop function if exists public.create_purchase_notification(
  uuid, text, text, numeric, numeric, numeric, timestamptz
);

-- =============================================================================
-- 1. Verify Migration 009 & 010 Prerequisites (read-only safety checks)
-- =============================================================================
do $$
begin
  if not exists (
    select 1
      from pg_enum e
      join pg_type t on t.oid = e.enumtypid
      join pg_namespace n on n.oid = t.typnamespace
     where n.nspname = 'public'
       and t.typname = 'point_tx_type'
       and e.enumlabel = 'purchase_reward'
  ) then
    raise exception 'Prerequisite missing: run and commit Migration 009 first (point_tx_type.purchase_reward)';
  end if;

  if not exists (
    select 1
      from pg_enum e
      join pg_type t on t.oid = e.enumtypid
      join pg_namespace n on n.oid = t.typnamespace
     where n.nspname = 'public'
       and t.typname = 'notification_type'
       and e.enumlabel = 'purchase'
  ) then
    raise exception 'Prerequisite missing: run and commit Migration 009 first (notification_type.purchase)';
  end if;

  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'points_transactions'
       and column_name  = 'invoice_reference'
  ) then
    raise exception 'Prerequisite missing: run Migration 010 first (points_transactions.invoice_reference)';
  end if;

  if not exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name   = 'notifications'
       and column_name  = 'dedupe_key'
  ) then
    raise exception 'Prerequisite missing: run Migration 010 first (notifications.dedupe_key)';
  end if;
end $$;

-- =============================================================================
-- 2. First-Time Tutorial Completion Column & RPC on `public.profiles`
-- =============================================================================
alter table public.profiles
  add column if not exists tutorial_completed_at timestamptz;

-- Authenticated students may record completion strictly for their own profile.
-- Does NOT weaken `protect_profile_fields()` or RLS policies.
create or replace function public.complete_student_tutorial()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_completed_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  update public.profiles
     set tutorial_completed_at = coalesce(tutorial_completed_at, now())
   where id = v_user_id
  returning tutorial_completed_at into v_completed_at;

  return v_completed_at;
end;
$$;

revoke all on function public.complete_student_tutorial() from public, anon;
grant execute on function public.complete_student_tutorial() to authenticated;

-- =============================================================================
-- 3. Performance Index for Live Unread Notifications Counter
-- =============================================================================
create index if not exists idx_notifications_user_unread
  on public.notifications (user_id)
  where user_id is not null and is_read = false;

-- =============================================================================
-- 4. Authoritative Verified QR Purchase Reward (+3 pts) & Purchase Notification
--    (COMMENTED OUT until exact `public.merchant_invoices` columns and confirmed
--     status / QR-verification fields are inspected in the live Supabase project.)
--
--    Security & Correctness Guarantees:
--    * Accepts ONLY `p_invoice_id uuid` — NEVER trusts caller-supplied student ID,
--      merchant name, invoice reference, status, or financial amounts.
--    * Locks the authoritative `public.merchant_invoices` row (`FOR UPDATE`).
--    * Awards EXACTLY 3 points (`v_reward constant integer := 3`).
--    * Requires:
--        1. Confirmed/completed invoice status (never failed, cancelled, pending, rolled back).
--        2. Verified TULLAB PRO student QR flow (`student_user_id IS NOT NULL` +
--           verified QR flag/column confirmed in `merchant_invoices`).
--        3. Existing student row in `public.profiles`.
--    * Atomicity:
--        - Single PostgreSQL transaction inserts `points_transactions` FIRST.
--        - Checks `GET DIAGNOSTICS v_tx_inserted = ROW_COUNT`.
--        - Increments `public.profiles.points_balance` by EXACTLY 3 ONLY when
--          `v_tx_inserted = 1` (impossible to double-award or diverge).
--        - Writes one deduplicated `purchase` notification (`dedupe_key = 'purchase:' || upper(v_invoice_ref)`)
--          with bilingual Arabic/English copy and full SYP receipt metadata matching
--          `src/lib/purchaseNotification.ts`.
--        - Any error rolls back ledger + balance + notification together.
--    * `service_role`-ONLY (`REVOKE ALL FROM public, anon, authenticated`).
--    * Does NOT modify existing invoice records, discount calculations, or referrals.
-- =============================================================================
/*
create or replace function public.award_verified_merchant_invoice_reward(
  p_invoice_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice          public.merchant_invoices%rowtype;
  v_reward           constant integer := 3;
  v_invoice_ref      text;
  v_merchant_name    text;
  v_original_amount  numeric;
  v_discount_amount  numeric;
  v_final_amount     numeric;
  v_purchased_at     timestamptz;
  v_dedupe_key       text;
  v_tx_inserted      integer := 0;
  v_notif_id         uuid;
  v_amount_ar        text := '';
  v_amount_en        text := '';
  v_metadata         jsonb;
begin
  if p_invoice_id is null then
    raise exception 'p_invoice_id is required';
  end if;

  -- 1. Lock and read the AUTHORITATIVE persisted invoice row.
  select *
    into v_invoice
    from public.merchant_invoices
   where id = p_invoice_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invoice_not_found');
  end if;

  -- 2. Verify invoice status is confirmed/completed.
  --    REPLACE <<CONFIRMED_STATUS>> and column name if different.
  if v_invoice.status is distinct from '<<CONFIRMED_STATUS>>' then
    return jsonb_build_object('ok', false, 'reason', 'invoice_not_confirmed');
  end if;

  -- 3. Verify invoice came through the verified student QR flow.
  --    REPLACE <<STUDENT_USER_ID_COL>> and <<QR_VERIFIED_CHECK>> with actual columns.
  if v_invoice.student_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_verified_student');
  end if;
  -- Example:
  -- if not coalesce(v_invoice.qr_verified, false) then
  --   return jsonb_build_object('ok', false, 'reason', 'not_qr_verified');
  -- end if;

  if not exists (
    select 1 from public.profiles p where p.id = v_invoice.student_user_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'student_not_found');
  end if;

  -- 4. Extract authoritative invoice reference, merchant name, amounts, and timestamp.
  --    REPLACE column names below to match actual `public.merchant_invoices` schema.
  v_invoice_ref     := upper(trim(coalesce(v_invoice.invoice_reference, v_invoice.id::text)));
  v_merchant_name   := coalesce(nullif(trim(v_invoice.merchant_name), ''), 'TULLAB PRO Partner');
  v_original_amount := v_invoice.original_amount;
  v_discount_amount := v_invoice.discount_amount;
  v_final_amount    := v_invoice.final_amount;
  v_purchased_at    := coalesce(v_invoice.created_at, now());
  v_dedupe_key      := 'purchase:' || v_invoice_ref;

  if v_invoice_ref = '' then
    raise exception 'Authoritative invoice reference is empty for invoice %', p_invoice_id;
  end if;

  if v_final_amount is not null then
    v_amount_ar := ' بمبلغ نهائي ' || regexp_replace(to_char(v_final_amount, 'FM999,999,999,990.00'), '\.?0+$', '') || ' ل.س';
    v_amount_en := ' for ' || regexp_replace(to_char(v_final_amount, 'FM999,999,999,990.00'), '\.?0+$', '') || ' SYP';
  end if;

  v_metadata := jsonb_strip_nulls(
    jsonb_build_object(
      'merchant_name', v_merchant_name,
      'invoice_reference', v_invoice_ref,
      'original_amount', v_original_amount,
      'discount_amount', v_discount_amount,
      'final_amount', v_final_amount,
      'purchased_at', to_char(v_purchased_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'points_awarded', v_reward
    )
  );

  perform set_config('app.privileged_rpc', 'true', true);

  -- 5. Atomically claim the unique purchase_reward ledger entry FIRST.
  --    Protected by Migration 010's `idx_points_tx_unique_purchase_invoice`
  --    on (tx_type, upper(trim(invoice_reference))) AND Migration 001's
  --    `idx_points_tx_unique_ref` on (user_id, tx_type, reference_id).
  begin
    insert into public.points_transactions (
      user_id,
      tx_type,
      amount,
      description_ar,
      description_en,
      reference_type,
      reference_id,
      merchant_name,
      invoice_reference,
      metadata
    )
    values (
      v_invoice.student_user_id,
      'purchase_reward',
      v_reward,
      'مكافأة شراء مؤكد لدى ' || v_merchant_name || ' (+3 نقاط)',
      'Confirmed purchase reward at ' || v_merchant_name || ' (+3 points)',
      'merchant_invoice',
      v_invoice.id,
      v_merchant_name,
      v_invoice_ref,
      v_metadata
    )
    on conflict (tx_type, upper(trim(invoice_reference)))
      where tx_type = 'purchase_reward' and invoice_reference is not null
    do nothing;

    get diagnostics v_tx_inserted = row_count;
  exception when unique_violation then
    v_tx_inserted := 0;
  end;

  -- 6. Increment balance by EXACTLY 3 ONLY when the ledger row was newly inserted.
  if v_tx_inserted = 1 then
    update public.profiles
       set points_balance = points_balance + v_reward
     where id = v_invoice.student_user_id;
  end if;

  -- 7. Insert exactly ONE deduplicated bilingual `purchase` notification.
  --    Runs independently of v_tx_inserted so a previous partial outage before
  --    notification insertion heals safely without ever re-awarding points.
  insert into public.notifications (
    user_id,
    notification_type,
    title_ar,
    title_en,
    body_ar,
    body_en,
    action_route,
    metadata,
    dedupe_key
  )
  values (
    v_invoice.student_user_id,
    'purchase',
    'تم تسجيل عملية شراء جديدة',
    'Purchase Confirmed',
    'تمت عملية الشراء بنجاح لدى ' || v_merchant_name || v_amount_ar || ' (رقم الفاتورة: ' || v_invoice_ref || '). تمت إضافة 3 نقاط إلى رصيدك.',
    'Your purchase at ' || v_merchant_name || v_amount_en || ' was confirmed (Invoice: ' || v_invoice_ref || '). 3 points were added to your balance.',
    'rewards',
    v_metadata,
    v_dedupe_key
  )
  on conflict (user_id, dedupe_key)
    where user_id is not null and dedupe_key is not null
  do nothing
  returning id into v_notif_id;

  perform set_config('app.privileged_rpc', 'false', true);

  return jsonb_build_object(
    'ok', true,
    'rewarded', (v_tx_inserted = 1),
    'already_rewarded', (v_tx_inserted = 0),
    'points_awarded', case when v_tx_inserted = 1 then v_reward else 0 end,
    'notification_created', (v_notif_id is not null),
    'invoice_reference', v_invoice_ref
  );
end;
$$;

revoke all on function public.award_verified_merchant_invoice_reward(uuid)
  from public, anon, authenticated;
grant execute on function public.award_verified_merchant_invoice_reward(uuid)
  to service_role;

-- Optional atomic DB trigger (RECOMMENDED once columns/status are confirmed):
-- Guarantees zero points/notifications if the invoice insert/update rolls back.
create or replace function public.trg_reward_and_notify_on_merchant_invoice()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from '<<CONFIRMED_STATUS>>' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = '<<CONFIRMED_STATUS>>' then
    return new;
  end if;
  if new.student_user_id is null then
    return new;
  end if;

  perform public.award_verified_merchant_invoice_reward(new.id);
  return new;
end;
$$;

drop trigger if exists trg_merchant_invoices_reward_and_notify on public.merchant_invoices;
create trigger trg_merchant_invoices_reward_and_notify
  after insert or update of status on public.merchant_invoices
  for each row execute function public.trg_reward_and_notify_on_merchant_invoice();
*/
