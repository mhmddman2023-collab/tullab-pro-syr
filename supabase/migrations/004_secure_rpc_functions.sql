-- TULLAB PRO | طلاب برو
-- Migration 004: Secure Server-Side RPC Functions
-- All points rewards, quiz submissions, and referrals execute atomically inside PostgreSQL.

-- 1. Submit quiz attempt and award points safely (anti-replay, server-calculated score)
create or replace function public.submit_quiz_attempt(
  p_quiz_id uuid,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_difficulty public.difficulty_level;
  v_question record;
  v_total integer := 0;
  v_score integer := 0;
  v_points integer := 0;
  v_already_rewarded boolean := false;
  v_attempt_id uuid;
  v_selected integer;
  v_results jsonb := '[]'::jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_verified_user() then
    raise exception 'Email verification required';
  end if;

  select user_id, difficulty into v_owner_id, v_difficulty
  from public.quizzes
  where id = p_quiz_id;

  if v_owner_id is null or v_owner_id <> v_user_id then
    raise exception 'Quiz not found';
  end if;

  for v_question in
    select id, correct_option_index, explanation
    from public.quiz_questions
    where quiz_id = p_quiz_id
    order by sort_order asc
  loop
    v_total := v_total + 1;
    v_selected := null;
    if p_answers ? v_question.id::text then
      v_selected := (p_answers ->> v_question.id::text)::integer;
    end if;

    if v_selected is not null and v_selected = v_question.correct_option_index then
      v_score := v_score + 1;
    end if;

    v_results := v_results || jsonb_build_object(
      'question_id', v_question.id,
      'selected_index', v_selected,
      'correct_option_index', v_question.correct_option_index,
      'is_correct', (v_selected is not null and v_selected = v_question.correct_option_index),
      'explanation', coalesce(v_question.explanation, '')
    );
  end loop;

  if v_total = 0 then
    raise exception 'Quiz has no questions';
  end if;

  -- Reward only once per quiz (prevents farming points by repeating same quiz)
  select exists (
    select 1 from public.points_transactions
    where user_id = v_user_id
      and tx_type = 'quiz_reward'
      and reference_id = p_quiz_id
  ) into v_already_rewarded;

  if not v_already_rewarded and (v_score::float / v_total::float) >= 0.5 then
    v_points := case v_difficulty
      when 'easy' then 10
      when 'medium' then 20
      when 'hard' then 30
    end;
  end if;

  insert into public.quiz_attempts (quiz_id, user_id, answers, score, total_questions, points_awarded)
  values (p_quiz_id, v_user_id, p_answers, v_score, v_total, v_points)
  returning id into v_attempt_id;

  if v_points > 0 then
    perform set_config('app.privileged_rpc', 'true', true);
    insert into public.points_transactions (user_id, tx_type, amount, description_ar, description_en, reference_type, reference_id)
    values (
      v_user_id,
      'quiz_reward',
      v_points,
      'مكافأة اجتياز اختبار دراسي',
      'Study quiz completion reward',
      'quiz',
      p_quiz_id
    );

    update public.profiles
      set points_balance = points_balance + v_points
      where id = v_user_id;

    insert into public.notifications (user_id, notification_type, title_ar, title_en, body_ar, body_en, action_route)
    values (
      v_user_id,
      'reward',
      'تمت إضافة نقاط جديدة',
      'New points earned',
      'حصلت على ' || v_points || ' نقطة لإكمال الاختبار بنجاح.',
      'You earned ' || v_points || ' points for passing the quiz.',
      'rewards'
    );
  end if;

  return jsonb_build_object(
    'attempt_id', v_attempt_id,
    'score', v_score,
    'total_questions', v_total,
    'points_awarded', v_points,
    'results', v_results
  );
end;
$$;

-- 2. Apply referral code (one-time per user, prevents self-referral & duplicates)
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
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select referred_by, is_verified into v_existing_referred_by, v_is_verified
  from public.profiles
  where id = v_user_id;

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

  return jsonb_build_object('ok', true, 'reward_points', v_reward);
end;
$$;

grant execute on function public.submit_quiz_attempt(uuid, jsonb) to authenticated;
grant execute on function public.apply_referral_code(text) to authenticated;
