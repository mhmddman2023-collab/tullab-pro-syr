import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2, MailCheck, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  getAuthRedirectUrl,
  resolveAuthCallback,
  type AuthCallbackResolution,
} from '../lib/authCallback';
import { toUserFriendlyError } from '../lib/errors';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from '../components/BrandMark';

function AuthCardLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  const { navigate, t } = useApp();
  const BackIcon = ArrowRight;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F6F5F9] dark:bg-[#0D0A14] tp-lattice-bg">
      <div className="tp-hero-wallpaper text-white px-5 pt-6 pb-14">
        <div className="max-w-lg mx-auto">
          <button
            type="button"
            onClick={() => navigate('home', { bypassGate: true })}
            className="min-h-[40px] inline-flex items-center gap-2 text-xs font-semibold text-white/85 hover:text-white mb-6 cursor-pointer"
          >
            <BackIcon className="w-4 h-4" />
            <span>{t.auth.backToHome}</span>
          </button>
          <div className="flex items-center gap-3">
            <BrandMark size={48} variant="gold" />
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-white">{title}</h1>
              <p className="text-xs sm:text-sm text-white/80 mt-0.5 leading-relaxed">{subtitle}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 px-4 -mt-8 pb-10">
        <div className="max-w-lg mx-auto bg-white dark:bg-[#191327] rounded-3xl p-6 sm:p-7 border border-[#E7E2F1] dark:border-[#2C2244] shadow-lg animate-fade-up">
          {children}
        </div>
      </div>
    </div>
  );
}

function BackendUnavailableNotice() {
  const { t, navigate } = useApp();
  const { isAuthenticated, hasAccountHistory } = useAuth();
  const canShowGuestBtn = !isAuthenticated && !hasAccountHistory;
  return (
    <div className="rounded-2xl bg-[#F8F5FC] dark:bg-[#231B36] border border-[#E2D9F0] dark:border-[#362B52] p-5 text-center space-y-3">
      <AlertCircle className="w-8 h-8 text-[#4F2987] dark:text-[#E4C981] mx-auto" />
      <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
        {t.auth.serviceUnavailableTitle}
      </h2>
      <p className="text-xs leading-relaxed text-[#5C5172] dark:text-[#BCB2D0]">
        {t.auth.serviceUnavailableDesc}
      </p>
      {canShowGuestBtn && (
        <button
          type="button"
          onClick={() => navigate('home', { bypassGate: true })}
          className="min-h-[44px] px-5 rounded-xl bg-[#4F2987] text-white text-sm font-semibold hover:bg-[#3D1F69] transition-colors cursor-pointer"
        >
          {t.auth.continueAsGuest}
        </button>
      )}
    </div>
  );
}

export function LoginPage() {
  const { t, lang, navigate, showToast } = useApp();
  const { isConfigured, setPendingVerificationEmail, markHasAccount } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const inFlightRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || !supabase) return;
    setErrorMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg(lang === 'ar' ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور.' : 'Please enter your email and password.');
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        const friendly = toUserFriendlyError(error, lang);
        setErrorMsg(friendly);
        if (error.message.toLowerCase().includes('email not confirmed')) {
          setPendingVerificationEmail(cleanEmail);
          navigate('verify-email', { bypassGate: true });
        }
        return;
      }

      if (data.user && !data.user.email_confirmed_at) {
        markHasAccount();
        setPendingVerificationEmail(cleanEmail);
        await supabase.auth.signOut();
        navigate('verify-email', { bypassGate: true });
        return;
      }

      markHasAccount();
      showToast(lang === 'ar' ? 'مرحباً بعودتك إلى طلاب برو.' : 'Welcome back to TULLAB PRO.', 'success');
      navigate('home', { bypassGate: true });
    } catch (err) {
      setErrorMsg(toUserFriendlyError(err, lang));
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthCardLayout title={t.auth.loginTitle} subtitle={t.auth.loginSubtitle}>
      {!isConfigured ? (
        <BackendUnavailableNotice />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div role="alert" className="rounded-xl bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F2C7D0] dark:border-[#6A2B3C] px-4 py-3 text-xs font-medium text-[#8C2038] dark:text-[#F8B4C4]">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
              {t.auth.email}
            </label>
            <input
              type="email"
              dir="ltr"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
              placeholder="student@example.com"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6]">
                {t.auth.password}
              </label>
              <button
                type="button"
                onClick={() => navigate('forgot-password', { bypassGate: true })}
                className="text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer"
              >
                {t.auth.forgotLink}
              </button>
            </div>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                dir="ltr"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[46px] pl-3.5 pr-11 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-pressed={showPw}
                aria-label={
                  showPw
                    ? lang === 'ar'
                      ? 'إخفاء كلمة المرور'
                      : 'Hide password'
                    : lang === 'ar'
                      ? 'إظهار كلمة المرور'
                      : 'Show password'
                }
                className="absolute inset-y-0 right-0 w-11 flex items-center justify-center rounded-r-xl text-[#6D6282] dark:text-[#ACA0C3] hover:text-[#4F2987] dark:hover:text-[#E4C981] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F2987]/40 cursor-pointer transition-colors"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{t.auth.loginBtn}</span>
          </button>

          <div className="pt-2 text-center text-xs text-[#5C5172] dark:text-[#B8AECB]">
            {t.auth.noAccount}{' '}
            <button
              type="button"
              onClick={() => navigate('register', { bypassGate: true })}
              className="font-bold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer"
            >
              {t.createAccount}
            </button>
          </div>
        </form>
      )}
    </AuthCardLayout>
  );
}

export function RegisterPage() {
  const { t, lang, navigate, governorates, universities } = useApp();
  const { isConfigured, setPendingVerificationEmail, markHasAccount } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [governorateId, setGovernorateId] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [customUniversity, setCustomUniversity] = useState('');
  const [major, setMajor] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const inFlightRef = useRef(false);

  const filteredUniversities = useMemo(() => {
    if (!governorateId) return universities;
    const matched = universities.filter(
      (u) => u.governorate_id === governorateId || u.is_virtual
    );
    return matched.length > 0 ? matched : universities;
  }, [governorateId, universities]);

  const isOtherUni = universityId === '__other__';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || !supabase) return;
    setErrorMsg('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();

    if (cleanName.length < 3) {
      setErrorMsg(lang === 'ar' ? 'يرجى إدخال الاسم الكامل بشكل صحيح.' : 'Please enter your full name.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg(lang === 'ar' ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.' : 'Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(t.auth.passwordMismatch);
      return;
    }

    const isUuid = (val: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: getAuthRedirectUrl(),
          data: {
            full_name: cleanName,
            phone: phone.trim() || null,
            governorate_id: isUuid(governorateId) ? governorateId : null,
            university_id: !isOtherUni && isUuid(universityId) ? universityId : null,
            custom_university: isOtherUni ? customUniversity.trim() || null : null,
            major: major.trim() || null,
          },
        },
      });

      if (error) {
        setErrorMsg(toUserFriendlyError(error, lang));
        return;
      }

      // When email confirmation is enabled and user already exists, identities array is empty
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setErrorMsg(
          lang === 'ar'
            ? 'هذا البريد مسجل مسبقاً، يمكنك تسجيل الدخول أو استعادة كلمة المرور.'
            : 'This email is already registered. You can sign in or reset your password.'
        );
        return;
      }

      markHasAccount();
      setPendingVerificationEmail(cleanEmail);
      navigate('verify-email', { bypassGate: true });
    } catch (err) {
      setErrorMsg(toUserFriendlyError(err, lang));
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthCardLayout title={t.auth.registerTitle} subtitle={t.auth.registerSubtitle}>
      {!isConfigured ? (
        <BackendUnavailableNotice />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div role="alert" className="rounded-xl bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F2C7D0] dark:border-[#6A2B3C] px-4 py-3 text-xs font-medium text-[#8C2038] dark:text-[#F8B4C4]">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
              {t.auth.fullName}
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {t.auth.email}
              </label>
              <input
                type="email"
                dir="ltr"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
                placeholder="student@example.com"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {t.auth.phone}
              </label>
              <input
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
                placeholder="+963 ..."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {t.auth.governorate}
              </label>
              <select
                value={governorateId}
                onChange={(e) => {
                  setGovernorateId(e.target.value);
                  setUniversityId('');
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
              >
                <option value="">{t.common.selectGovernorate}</option>
                {governorates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {lang === 'ar' ? g.name_ar : g.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {t.auth.university}
              </label>
              <select
                value={universityId}
                onChange={(e) => setUniversityId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
              >
                <option value="">{t.common.selectUniversity}</option>
                {filteredUniversities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {lang === 'ar' ? u.name_ar : u.name_en}
                  </option>
                ))}
                <option value="__other__">{t.auth.otherUniversity}</option>
              </select>
            </div>
          </div>

          {isOtherUni && (
            <div>
              <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {t.auth.customUniversityLabel}
              </label>
              <input
                type="text"
                value={customUniversity}
                onChange={(e) => setCustomUniversity(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
              {t.auth.major}
            </label>
            <input
              type="text"
              value={major}
              onChange={(e) => setMajor(e.target.value)}
              placeholder={t.auth.customMajorPlaceholder}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {t.auth.password}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  aria-label={
                    showPassword
                      ? lang === 'ar'
                        ? 'إخفاء كلمة المرور'
                        : 'Hide password'
                      : lang === 'ar'
                        ? 'إظهار كلمة المرور'
                        : 'Show password'
                  }
                  className="absolute inset-y-0 right-0 w-11 flex items-center justify-center rounded-r-xl text-[#6D6282] dark:text-[#ACA0C3] hover:text-[#4F2987] dark:hover:text-[#E4C981] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F2987]/40 cursor-pointer transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {t.auth.confirmPassword}
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-pressed={showConfirmPassword}
                  aria-label={
                    showConfirmPassword
                      ? lang === 'ar'
                        ? 'إخفاء تأكيد كلمة المرور'
                        : 'Hide confirm password'
                      : lang === 'ar'
                        ? 'إظهار تأكيد كلمة المرور'
                        : 'Show confirm password'
                  }
                  className="absolute inset-y-0 right-0 w-11 flex items-center justify-center rounded-r-xl text-[#6D6282] dark:text-[#ACA0C3] hover:text-[#4F2987] dark:hover:text-[#E4C981] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4F2987]/40 cursor-pointer transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{t.auth.registerBtn}</span>
          </button>

          <div className="pt-1 text-center text-xs text-[#5C5172] dark:text-[#B8AECB]">
            {t.auth.haveAccount}{' '}
            <button
              type="button"
              onClick={() => navigate('login', { bypassGate: true })}
              className="font-bold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer"
            >
              {t.signIn}
            </button>
          </div>
        </form>
      )}
    </AuthCardLayout>
  );
}

export function ForgotPasswordPage() {
  const { t, lang, navigate } = useApp();
  const { isConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [doneMsg, setDoneMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const inFlightRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || !supabase) return;
    setErrorMsg('');
    setDoneMsg('');

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: getAuthRedirectUrl(),
      });
      if (error) {
        setErrorMsg(toUserFriendlyError(error, lang));
        return;
      }
      setDoneMsg(t.auth.resetSentMsg);
    } catch (err) {
      setErrorMsg(toUserFriendlyError(err, lang));
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthCardLayout title={t.auth.forgotTitle} subtitle={t.auth.forgotSubtitle}>
      {!isConfigured ? (
        <BackendUnavailableNotice />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div role="alert" className="rounded-xl bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F2C7D0] dark:border-[#6A2B3C] px-4 py-3 text-xs font-medium text-[#8C2038] dark:text-[#F8B4C4]">
              {errorMsg}
            </div>
          )}
          {doneMsg && (
            <div className="rounded-xl bg-[#EFF7F2] dark:bg-[#193024] border border-[#C6E3D2] dark:border-[#2C5A41] px-4 py-3 text-xs font-medium text-[#1F5C3A] dark:text-[#A9DFBF]">
              {doneMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
              {t.auth.email}
            </label>
            <input
              type="email"
              dir="ltr"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
              placeholder="student@example.com"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{t.auth.sendResetBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('login', { bypassGate: true })}
            className="w-full min-h-[42px] text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer"
          >
            {t.signIn}
          </button>
        </form>
      )}
    </AuthCardLayout>
  );
}

export function VerifyEmailPage() {
  const { t, lang, navigate, showToast } = useApp();
  const { pendingVerificationEmail, user, isAuthenticated, hasAccountHistory } = useAuth();
  const canShowGuestBtn = !isAuthenticated && !hasAccountHistory;
  const targetEmail = pendingVerificationEmail || user?.email || '';
  const [cooldown, setCooldown] = useState(60);
  const [sending, setSending] = useState(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (inFlightRef.current || cooldown > 0 || !targetEmail || !supabase) return;
    inFlightRef.current = true;
    setSending(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail,
        options: { emailRedirectTo: getAuthRedirectUrl() },
      });
      if (error) {
        showToast(toUserFriendlyError(error, lang), 'error');
      } else {
        showToast(t.auth.resendSuccessMsg, 'success');
        setCooldown(60);
      }
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      inFlightRef.current = false;
      setSending(false);
    }
  };

  return (
    <AuthCardLayout title={t.auth.verifyTitle} subtitle={t.auth.verifySubtitle}>
      <div className="text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] mx-auto flex items-center justify-center">
          <MailCheck className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.auth.accountCreatedMsg}
          </p>
          {targetEmail && (
            <p dir="ltr" className="text-xs font-mono-tabular text-[#5C5172] dark:text-[#B8AECB]">
              {targetEmail}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleResend}
          disabled={cooldown > 0 || sending || !targetEmail}
          className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-55 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          {sending && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>
            {cooldown > 0
              ? `${t.auth.resendWait} ${cooldown} ${t.auth.seconds}`
              : t.auth.resendBtn}
          </span>
        </button>

        <div className="flex items-center justify-center gap-5 pt-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => navigate('login', { bypassGate: true })}
            className="text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer"
          >
            {t.signIn}
          </button>
          {canShowGuestBtn && (
            <button
              type="button"
              onClick={() => navigate('home', { bypassGate: true })}
              className="text-[#6D6282] dark:text-[#B4A9CA] hover:underline cursor-pointer"
            >
              {t.auth.continueAsGuest}
            </button>
          )}
        </div>
      </div>
    </AuthCardLayout>
  );
}

export function EmailCallbackPage() {
  const { t, navigate, showToast } = useApp();
  const { markHasAccount, refreshProfile, setPendingVerificationEmail } = useAuth();
  const [state, setState] = useState<'verifying' | AuthCallbackResolution['status']>('verifying');
  const [email, setEmail] = useState<string | null>(null);
  const autoRedirectRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    resolveAuthCallback().then((result) => {
      if (!active) return;
      setEmail(result.email);
      setState(result.status);

      if (result.status === 'verified' || result.status === 'recovery_ready') {
        markHasAccount();
        setPendingVerificationEmail(null);
        void refreshProfile();
        if (result.status === 'verified') {
          showToast(t.auth.callbackSuccessTitle, 'success');
          autoRedirectRef.current = window.setTimeout(() => {
            if (active) navigate('home', { bypassGate: true });
          }, 2600);
        }
      } else if (result.status === 'verified_no_session') {
        markHasAccount();
        setPendingVerificationEmail(null);
        showToast(t.auth.callbackSuccessTitle, 'success');
        autoRedirectRef.current = window.setTimeout(() => {
          if (active) navigate('login', { bypassGate: true });
        }, 3200);
      }
    });

    return () => {
      active = false;
      if (autoRedirectRef.current !== null) {
        window.clearTimeout(autoRedirectRef.current);
        autoRedirectRef.current = null;
      }
    };
  }, [markHasAccount, navigate, refreshProfile, setPendingVerificationEmail, showToast, t.auth.callbackSuccessTitle]);

  const cancelAutoRedirect = () => {
    if (autoRedirectRef.current !== null) {
      window.clearTimeout(autoRedirectRef.current);
      autoRedirectRef.current = null;
    }
  };

  const isSuccess = state === 'verified' || state === 'verified_no_session' || state === 'recovery_ready';

  const heading =
    state === 'verifying'
      ? t.auth.callbackVerifyingTitle
      : state === 'verified' || state === 'verified_no_session'
        ? t.auth.callbackSuccessTitle
        : state === 'recovery_ready'
          ? t.auth.callbackRecoveryTitle
          : state === 'expired'
            ? t.auth.callbackExpiredTitle
            : state === 'already_used'
              ? t.auth.callbackAlreadyUsedTitle
              : state === 'missing_params'
                ? t.auth.callbackMissingTitle
                : state === 'network_error'
                  ? t.auth.callbackNetworkErrorTitle
                  : t.auth.callbackInvalidTitle;

  const description =
    state === 'verifying'
      ? t.auth.callbackVerifyingDesc
      : state === 'verified'
        ? t.auth.callbackSuccessDesc
        : state === 'verified_no_session'
          ? t.auth.callbackSuccessNoSessionDesc
          : state === 'recovery_ready'
            ? t.auth.callbackRecoveryDesc
            : state === 'expired'
              ? t.auth.callbackExpiredDesc
              : state === 'already_used'
                ? t.auth.callbackAlreadyUsedDesc
                : state === 'missing_params'
                  ? t.auth.callbackMissingDesc
                  : state === 'network_error'
                    ? t.auth.callbackNetworkErrorDesc
                    : t.auth.callbackInvalidDesc;

  return (
    <AuthCardLayout title={heading} subtitle={t.auth.verifyTitle}>
      <div className="text-center space-y-5">
        {state === 'verifying' ? (
          <div className="w-16 h-16 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] mx-auto flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
        ) : isSuccess ? (
          <div className="w-16 h-16 rounded-2xl bg-[#ECFDF5] dark:bg-[#132E24] text-[#059669] dark:text-[#34D399] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
        ) : (
          <div className="w-16 h-16 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1922] text-[#B91C47] dark:text-[#F5A8BA] mx-auto flex items-center justify-center">
            <AlertCircle className="w-8 h-8" />
          </div>
        )}

        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-[#1A1328] dark:text-[#F4EFFB] leading-relaxed">
            {description}
          </p>
          {email && (
            <p dir="ltr" className="text-xs font-mono-tabular text-[#5C5172] dark:text-[#B8AECB]">
              {email}
            </p>
          )}
        </div>

        {state !== 'verifying' && (
          <div className="space-y-2.5 pt-1">
            {state === 'verified' || state === 'recovery_ready' ? (
              <button
                type="button"
                onClick={() => {
                  cancelAutoRedirect();
                  navigate('home', { bypassGate: true });
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white font-semibold text-sm flex items-center justify-center cursor-pointer transition-colors"
              >
                {t.auth.continueToApp}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  cancelAutoRedirect();
                  navigate('login', { bypassGate: true });
                }}
                className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white font-semibold text-sm flex items-center justify-center cursor-pointer transition-colors"
              >
                {t.signIn}
              </button>
            )}

            <div className="flex flex-wrap items-center justify-center gap-4 pt-1 text-xs font-semibold">
              {(state === 'expired' || state === 'invalid') && (
                <button
                  type="button"
                  onClick={() => {
                    cancelAutoRedirect();
                    navigate('verify-email', { bypassGate: true });
                  }}
                  className="text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer"
                >
                  {t.auth.resendBtn}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  cancelAutoRedirect();
                  navigate('home', { bypassGate: true });
                }}
                className="text-[#6D6282] dark:text-[#B4A9CA] hover:underline cursor-pointer"
              >
                {t.auth.backToHome}
              </button>
            </div>
          </div>
        )}
      </div>
    </AuthCardLayout>
  );
}

