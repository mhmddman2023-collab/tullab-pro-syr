-- TULLAB PRO | طلاب برو
-- Migration 006: Align public.businesses RLS SELECT policy with active Student Directory listings
-- AND harden public.apply_referral_code against duplicate balance increments on conflict.
--
-- IMPORTANT: Safe, additive/non-destructive migration for MANUAL review and execution
-- in the Supabase SQL Editor. This file is NOT executed automatically by the application.
-- No data, rows, or tables are deleted or modified.

-- 1. Allow public/students/guests to view active businesses (is_active = true) in Student Directory,
--    matching the frontend query in fetchDirectoryListings (while keeping inactive rows hidden from public
--    and keeping admin-only write policy `businesses_admin_manage` strictly unchanged).
drop policy if exists "businesses_public_read_verified" on public.businesses;
drop policy if exists "businesses_public_read_active" on public.businesses;

create policy "businesses_public_read_active" on public.businesses
  for select using (is_active = true or public.is_staff());

-- 2. Harden apply_referral_code so points_balance is only incremented when a new referral
--    points_transactions row was actually inserted (prevents double-crediting under race conditions).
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
  v_reward integer := 25;
  v_tx_inserted integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select referred_by, is_verified into v_existing_referred_by, v_is_verified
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
  where upper(referral_code) = upper(trim(p_code));

  if v_referrer_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
  end if;

  if v_referrer_id = v_user_id then
    return jsonb_build_object('ok', false, 'reason', 'self_referral');
  end if;

  perform set_config('app.privileged_rpc', 'true', true);

  update public.profiles set referred_by = v_referrer_id where id = v_user_id;

  insert into public.referrals (referrer_id, referred_id, status, reward_points, verified_at, rewarded_at)
  values (v_referrer_id, v_user_id, 'rewarded', v_reward, now(), now())
  on conflict (referred_id) do nothing;

  insert into public.points_transactions (user_id, tx_type, amount, description_ar, description_en, reference_type, reference_id)
  values (
    v_referrer_id,
    'referral_bonus',
    v_reward,
    'مكافأة دعوة طالب جديد بعد تفعيل بريده',
    'Referral bonus after email verification',
    'referral',
    v_user_id
  )
  on conflict do nothing;

  get diagnostics v_tx_inserted = row_count;

  if v_tx_inserted > 0 then
    update public.profiles
      set points_balance = points_balance + v_reward
      where id = v_referrer_id;

    insert into public.notifications (user_id, notification_type, title_ar, title_en, body_ar, body_en, action_route)
    values (
      v_referrer_id,
      'reward',
      'مكافأة إحالة جديدة',
      'New referral reward',
      'انضم صديقك عبر رمز الدعوة الخاص بك وتم إضافة ' || v_reward || ' نقطة إلى رصيدك.',
      'A friend joined using your referral code and ' || v_reward || ' points were added.',
      'rewards'
    );
  end if;

  return jsonb_build_object('ok', true, 'reward_points', case when v_tx_inserted > 0 then v_reward else 0 end);
end;
$$;

grant execute on function public.apply_referral_code(text) to authenticated;
