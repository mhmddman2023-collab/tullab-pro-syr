import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Camera,
  ChevronLeft,
  Compass,
  FileText,
  Fingerprint,
  Globe,
  Heart,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Moon,
  QrCode,
  ScanFace,
  Share2,
  Shield,
  Sun,
  Trash2,
  User,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useAppLock } from '../context/AppLockContext';
import {
  deleteAvatarFile,
  removeAvatar,
  updateUserAvatarUrl,
  uploadAvatar,
} from '../services/dataService';
import {
  requestStudentQrToken,
  revokeStudentQrToken,
  type StudentQrTokenPayload,
} from '../services/studentQrService';
import { StudentQrModal } from '../components/rewards/StudentQrModal';
import { isValidSafeUrl, toUserFriendlyError } from '../lib/errors';
import pkg from '../../package.json';

export function SettingsPage() {
  const {
    t,
    lang,
    setLang,
    theme,
    setTheme,
    notificationsEnabled,
    setNotificationsEnabled,
    navigate,
    openGuestGate,
    showToast,
    startTutorial,
  } = useApp();
  const {
    user,
    loading: authLoading,
    isAuthenticated,
    isVerifiedMember,
    profile,
    refreshProfile,
    signOut,
  } = useAuth();
  const {
    capabilities: lockCapabilities,
    hasBiometricEnabled,
    biometricRequiresReverify,
    lockNow,
    enrollBiometric,
    verifyAccountPassword,
    changePasscode,
  } = useAppLock();
  const Chevron = ChevronLeft;
  const appVersion = pkg.version;

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [lockActionBusy, setLockActionBusy] = useState(false);
  const [securityPanel, setSecurityPanel] = useState<'none' | 'verify_for_biometric' | 'change_pin'>('none');
  const [securityPassword, setSecurityPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [securityError, setSecurityError] = useState('');
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Student QR state kept strictly in memory (never stored in localStorage/sessionStorage)
  const [qrOpen, setQrOpen] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrMutating, setQrMutating] = useState<'regenerate' | 'revoke' | null>(null);
  const [qrRevoked, setQrRevoked] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrTokenData, setQrTokenData] = useState<StudentQrTokenPayload | null>(null);
  const qrInFlightRef = useRef(false);

  // Clear in-memory QR token immediately when the authenticated user changes or signs out
  useEffect(() => {
    setQrOpen(false);
    setQrTokenData(null);
    setQrRevoked(false);
    setQrError('');
  }, [user?.id]);

  const avatarUrl =
    profile?.avatar_url && isValidSafeUrl(profile.avatar_url) ? profile.avatar_url : null;

  const displayName =
    profile?.full_name ||
    (typeof user?.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()
      ? user.user_metadata.full_name.trim()
      : '') ||
    profile?.email ||
    user?.email ||
    '';

  const displayEmail = profile?.email || user?.email || '';

  const handleCardAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || avatarBusy) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast(
        lang === 'ar'
          ? 'اختر صورة بصيغة JPG أو PNG أو WEBP.'
          : 'Choose a JPG, PNG, or WEBP image.',
        'error'
      );
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showToast(
        lang === 'ar'
          ? 'حجم الصورة يجب ألا يتجاوز 4 ميغابايت.'
          : 'Image size must not exceed 4 MB.',
        'error'
      );
      return;
    }

    setAvatarBusy(true);
    setConfirmRemoveAvatar(false);
    const previousUrl = profile?.avatar_url ?? null;
    try {
      const nextUrl = await uploadAvatar(user.id, file);
      await updateUserAvatarUrl(user.id, nextUrl);
      if (previousUrl && previousUrl !== nextUrl) {
        try {
          await deleteAvatarFile(user.id, previousUrl);
        } catch {
          // Non-fatal cleanup
        }
      }
      await refreshProfile();
      showToast(
        lang === 'ar' ? 'تم تحديث الصورة الشخصية بنجاح.' : 'Profile picture updated successfully.',
        'success'
      );
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleCardAvatarRemove = async () => {
    if (!user || !avatarUrl || avatarBusy) return;
    setAvatarBusy(true);
    try {
      await removeAvatar(user.id, profile?.avatar_url);
      await refreshProfile();
      setConfirmRemoveAvatar(false);
      showToast(
        lang === 'ar' ? 'تمت إزالة الصورة الشخصية.' : 'Profile picture removed.',
        'success'
      );
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleShareApp = async () => {
    const shareUrl = window.location.origin;
    const shareText =
      lang === 'ar'
        ? `تطبيق طلاب برو (TULLAB PRO) — ادرس بذكاء، ووفّر أكثر: ${shareUrl}`
        : `TULLAB PRO — Study Smarter, Save More: ${shareUrl}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'TULLAB PRO | طلاب برو',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // user canceled share sheet
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(t.settings.shareCopied, 'success');
    } catch {
      showToast(shareUrl, 'info');
    }
  };

  const handleFavoritesClick = () => {
    if (!isAuthenticated) {
      openGuestGate();
    } else if (!isVerifiedMember) {
      navigate('verify-email', { bypassGate: true });
    } else {
      navigate('favorites');
    }
  };

  const handleRewardsClick = () => {
    if (!isAuthenticated) {
      openGuestGate();
    } else if (!isVerifiedMember) {
      navigate('verify-email', { bypassGate: true });
    } else {
      navigate('rewards');
    }
  };

  const fetchQrToken = async (action: 'issue' | 'regenerate') => {
    if (qrInFlightRef.current) return;
    if (!user) {
      setQrError(
        lang === 'ar'
          ? 'يرجى تسجيل الدخول أولاً لعرض رمز QR الخاص بك.'
          : 'Please sign in first to view your QR code.'
      );
      return;
    }

    qrInFlightRef.current = true;
    setQrError('');
    if (action === 'issue') {
      setQrLoading(true);
    } else {
      setQrMutating('regenerate');
    }

    try {
      const payload = await requestStudentQrToken(action, lang);
      setQrTokenData(payload);
      setQrRevoked(false);
      if (action === 'regenerate') {
        showToast(t.rewards.qrRegeneratedToast, 'success');
      }
    } catch (err) {
      setQrTokenData(null);
      setQrError(toUserFriendlyError(err, lang));
    } finally {
      qrInFlightRef.current = false;
      setQrLoading(false);
      setQrMutating(null);
    }
  };

  const handleOpenQr = () => {
    if (!isAuthenticated) {
      openGuestGate();
      return;
    }
    if (!isVerifiedMember) {
      navigate('verify-email', { bypassGate: true });
      return;
    }
    setQrOpen(true);
    if (qrTokenData && !qrRevoked && !qrError) {
      const notExpired =
        !qrTokenData.expiresAt || new Date(qrTokenData.expiresAt).getTime() > Date.now();
      if (notExpired) return;
    }
    void fetchQrToken('issue');
  };

  const handleRevokeQr = async () => {
    if (qrInFlightRef.current || !user) return;
    qrInFlightRef.current = true;
    setQrError('');
    setQrMutating('revoke');
    try {
      await revokeStudentQrToken(lang);
      setQrTokenData(null);
      setQrRevoked(true);
      showToast(t.rewards.qrRevokedToast, 'info');
    } catch (err) {
      setQrError(toUserFriendlyError(err, lang));
    } finally {
      qrInFlightRef.current = false;
      setQrMutating(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* A. ACCOUNT HEADER */}
      <section className="tp-hero-wallpaper rounded-3xl p-6 text-white shadow-md">
        {isAuthenticated && authLoading && !profile ? (
          <div className="flex items-center gap-4 animate-pulse" aria-busy="true">
            <div className="w-16 h-16 rounded-2xl bg-white/15 shrink-0" />
            <div className="flex-1 space-y-2.5">
              <div className="h-3 w-24 rounded-full bg-white/15" />
              <div className="h-5 w-44 rounded-full bg-white/20" />
              <div className="h-3 w-36 rounded-full bg-white/12" />
            </div>
          </div>
        ) : isAuthenticated ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 sm:gap-5">
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                <div className="relative shrink-0">
                  <div className="w-16 h-16 rounded-2xl bg-white/15 border-2 border-[#E4C981]/60 flex items-center justify-center overflow-hidden">
                    {avatarBusy ? (
                      <Loader2 className="w-6 h-6 animate-spin text-[#E4C981]" />
                    ) : avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-8 h-8 text-white/90" />
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label={lang === 'ar' ? 'رفع صورة شخصية' : 'Upload profile picture'}
                    title={lang === 'ar' ? 'رفع صورة شخصية' : 'Upload profile picture'}
                    className="absolute -bottom-1.5 -end-1.5 w-7 h-7 rounded-lg bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] flex items-center justify-center shadow cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>

                  {avatarUrl && (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => setConfirmRemoveAvatar((prev) => !prev)}
                      aria-label={lang === 'ar' ? 'إزالة الصورة الشخصية' : 'Remove profile picture'}
                      title={lang === 'ar' ? 'إزالة الصورة الشخصية' : 'Remove profile picture'}
                      className="absolute -top-1.5 -start-1.5 w-6 h-6 rounded-lg bg-[#2A144A]/90 hover:bg-[#9E2242] border border-white/25 text-white flex items-center justify-center shadow cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}

                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleCardAvatarChange}
                  />
                </div>

                <div className="min-w-0">
                  {isVerifiedMember ? (
                    <div className="text-[11px] font-semibold text-[#E4C981] mb-0.5">
                      {t.verifiedMember}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate('verify-email', { bypassGate: true })}
                      className="text-[11px] font-semibold text-[#E4C981] hover:underline mb-0.5 cursor-pointer"
                    >
                      {lang === 'ar' ? 'بانتظار تفعيل البريد الإلكتروني' : 'Email verification pending'}
                    </button>
                  )}
                  <h1 className="text-xl font-extrabold truncate">{displayName}</h1>
                  {displayEmail && (
                    <p dir="ltr" className="text-xs text-white/80 truncate mt-0.5">
                      {displayEmail}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenQr}
                  aria-label={lang === 'ar' ? 'QR الخصم' : 'Discount QR'}
                  title={lang === 'ar' ? 'QR الخصم' : 'Discount QR'}
                  className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 border border-[#E4C981]/65 text-[#E4C981] flex items-center justify-center shadow-sm cursor-pointer transition-colors"
                >
                  <QrCode className="w-5 h-5" />
                </button>
                <span className="text-[10px] font-bold text-[#E4C981] whitespace-nowrap">
                  {lang === 'ar' ? 'QR الخصم' : 'Discount QR'}
                </span>
              </div>
            </div>

            {avatarUrl && confirmRemoveAvatar && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-white/95">
                  {lang === 'ar'
                    ? 'هل تريد إزالة صورتك الشخصية والعودة للصورة الافتراضية؟'
                    : 'Remove your profile picture and return to the default avatar?'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={handleCardAvatarRemove}
                    className="min-h-[32px] px-3 rounded-lg bg-[#D64565] hover:bg-[#BE3352] text-white font-bold cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    {lang === 'ar' ? 'تأكيد الإزالة' : 'Remove'}
                  </button>
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => setConfirmRemoveAvatar(false)}
                    className="min-h-[32px] px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer transition-colors"
                  >
                    {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-white/12 border-2 border-[#E4C981]/40 flex items-center justify-center shrink-0">
                <User className="w-8 h-8 text-[#F0DA98]" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#E4C981] mb-0.5">
                  {t.settings.guestHeaderTitle}
                </div>
                <h1 className="text-lg sm:text-xl font-extrabold leading-tight">
                  TULLAB PRO | طلاب برو
                </h1>
                <p className="text-xs sm:text-sm text-white/80 mt-0.5">
                  {t.settings.brandSlogan}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => navigate('login', { bypassGate: true })}
                className="min-h-[46px] px-4 rounded-xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>{t.signIn}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('register', { bypassGate: true })}
                className="min-h-[46px] px-4 rounded-xl bg-white/12 hover:bg-white/22 border border-white/25 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <UserPlus className="w-4 h-4" />
                <span>{t.createAccount}</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* B. SETTINGS */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold text-[#3C3252] dark:text-[#D5CCE6] px-1">
          {t.settings.settingsSection}
        </h2>
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-5 shadow-sm">
          {/* Notifications Settings */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {t.settings.notificationsPref}
                </div>
                <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3] truncate">
                  {t.settings.notificationsDesc}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notificationsEnabled}
              onClick={() => {
                const next = !notificationsEnabled;
                setNotificationsEnabled(next);
                showToast(
                  next ? t.settings.notificationsOn : t.settings.notificationsOff,
                  'info'
                );
              }}
              className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                notificationsEnabled
                  ? 'bg-[#4F2987]'
                  : 'bg-[#D3CBE3] dark:bg-[#352B4C]'
              }`}
            >
              <span
                className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${
                  notificationsEnabled ? 'end-1' : 'start-1'
                }`}
              />
            </button>
          </div>

          <div className="h-px bg-[#F0ECF7] dark:bg-[#2A2040]" />

          {/* Application Language */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {t.settings.language}
                </div>
                <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3] truncate">
                  {t.settings.languageDesc}
                </div>
              </div>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-[#F4F0FA] dark:bg-[#120D1D] border border-[#E4DCF2] dark:border-[#2C2244] self-start sm:self-center">
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  lang === 'ar'
                    ? 'bg-[#4F2987] text-white'
                    : 'text-[#5C5172] dark:text-[#BCB2D0]'
                }`}
              >
                {t.settings.arabic}
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  lang === 'en'
                    ? 'bg-[#4F2987] text-white'
                    : 'text-[#5C5172] dark:text-[#BCB2D0]'
                }`}
              >
                {t.settings.english}
              </button>
            </div>
          </div>

          <div className="h-px bg-[#F0ECF7] dark:bg-[#2A2040]" />

          {/* Application Appearance */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                {theme === 'light' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {t.settings.appearance}
                </div>
                <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3] truncate">
                  {t.settings.appearanceDesc}
                </div>
              </div>
            </div>
            <div className="inline-flex p-1 rounded-xl bg-[#F4F0FA] dark:bg-[#120D1D] border border-[#E4DCF2] dark:border-[#2C2244] self-start sm:self-center">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  theme === 'light'
                    ? 'bg-[#4F2987] text-white'
                    : 'text-[#5C5172] dark:text-[#BCB2D0]'
                }`}
              >
                {t.settings.light}
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  theme === 'dark'
                    ? 'bg-[#4F2987] text-white'
                    : 'text-[#5C5172] dark:text-[#BCB2D0]'
                }`}
              >
                {t.settings.dark}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* B2. APP LOCK & BIOMETRICS (verified student accounts only) */}
      {isAuthenticated && isVerifiedMember && (
        <section className="space-y-3">
          <h2 className="text-sm font-extrabold text-[#3C3252] dark:text-[#D5CCE6] px-1">
            {lang === 'ar' ? 'الأمان وقفل التطبيق' : 'Security & App Lock'}
          </h2>
          <div className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                  {lockCapabilities.platform === 'ios' ? (
                    <ScanFace className="w-5 h-5" />
                  ) : (
                    <Fingerprint className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {lang === 'ar' ? 'البصمة ورمز الدخول الشخصي' : 'Biometrics & Passcode'}
                  </div>
                  <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3] mt-0.5 leading-relaxed">
                    {hasBiometricEnabled
                      ? lang === 'ar'
                        ? 'مفعّل — يُقفل التطبيق تلقائياً عند مغادرته.'
                        : 'Active — app locks automatically when leaving.'
                      : biometricRequiresReverify
                        ? lang === 'ar'
                          ? 'تغيّرت بيانات البصمة. يلزم تأكيد كلمة المرور لإعادة تفعيلها.'
                          : 'Biometric enrollment changed. Verify password to re-enable.'
                        : lang === 'ar'
                          ? 'محمي برمز الدخول الشخصي.'
                          : 'Protected with your personal passcode.'}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={lockNow}
                className="min-h-[40px] px-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'قفل الآن' : 'Lock Now'}</span>
              </button>

              {lockCapabilities.available && (!hasBiometricEnabled || biometricRequiresReverify) && (
                <button
                  type="button"
                  disabled={lockActionBusy}
                  onClick={() => {
                    setSecurityError('');
                    setSecurityPassword('');
                    if (biometricRequiresReverify) {
                      setSecurityPanel('verify_for_biometric');
                    } else {
                      setLockActionBusy(true);
                      void enrollBiometric()
                        .then((res) => {
                          if (res.ok) {
                            showToast(
                              lang === 'ar' ? 'تم تفعيل المصادقة البيومترية.' : 'Biometrics enabled.',
                              'success'
                            );
                          } else {
                            showToast(
                              lang === 'ar'
                                ? 'تعذر تفعيل البصمة في هذا المتصفح حالياً.'
                                : 'Could not enable biometrics in this browser right now.',
                              'error'
                            );
                          }
                        })
                        .finally(() => setLockActionBusy(false));
                    }
                  }}
                  className="min-h-[40px] px-3 rounded-xl tp-glass-btn hover:border-[#4F2987] text-[#3D1F69] dark:text-[#E4C981] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                >
                  {lockCapabilities.platform === 'ios' ? (
                    <ScanFace className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{lang === 'ar' ? 'تفعيل البصمة' : 'Enable Biometric'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setSecurityError('');
                  setSecurityPassword('');
                  setNewPin('');
                  setConfirmPin('');
                  setSecurityPanel((prev) => (prev === 'change_pin' ? 'none' : 'change_pin'));
                }}
                className="min-h-[40px] px-3 rounded-xl tp-glass-btn hover:border-[#4F2987] text-[#1A1328] dark:text-[#F4EFFB] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'تغيير رمز الدخول' : 'Change Passcode'}</span>
              </button>
            </div>

            {securityPanel === 'verify_for_biometric' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSecurityError('');
                  setLockActionBusy(true);
                  try {
                    const check = await verifyAccountPassword(securityPassword);
                    if (!check.ok) {
                      setSecurityError(
                        lang === 'ar' ? 'كلمة المرور غير صحيحة.' : 'Incorrect account password.'
                      );
                      return;
                    }
                    const res = await enrollBiometric();
                    if (!res.ok) {
                      setSecurityError(
                        lang === 'ar'
                          ? 'تعذر إعادة تفعيل البصمة حالياً.'
                          : 'Unable to re-enable biometrics right now.'
                      );
                      return;
                    }
                    setSecurityPanel('none');
                    setSecurityPassword('');
                    showToast(
                      lang === 'ar' ? 'تم إعادة تفعيل البصمة بنجاح.' : 'Biometrics re-enabled.',
                      'success'
                    );
                  } finally {
                    setLockActionBusy(false);
                  }
                }}
                className="rounded-2xl bg-[#F8F5FD] dark:bg-[#231A35] border border-[#E5DAF5] dark:border-[#362851] p-4 space-y-3"
              >
                <p className="text-xs font-semibold text-[#3F3554] dark:text-[#D0C7E2]">
                  {lang === 'ar'
                    ? 'أدخل كلمة مرور حسابك لإعادة تفعيل المصادقة البيومترية:'
                    : 'Enter your account password to re-enable biometrics:'}
                </p>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={securityPassword}
                  onChange={(e) => setSecurityPassword(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#140E20] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                />
                {securityError && (
                  <p className="text-xs font-semibold text-[#B91C47] dark:text-[#FDA4AF]">
                    {securityError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={lockActionBusy}
                    className="min-h-[38px] px-4 rounded-xl bg-[#4F2987] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecurityPanel('none')}
                    className="min-h-[38px] px-4 rounded-xl tp-glass-btn text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </form>
            )}

            {securityPanel === 'change_pin' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setSecurityError('');
                  if (newPin !== confirmPin) {
                    setSecurityError(
                      lang === 'ar' ? 'الرمزان غير متطابقين.' : 'Passcodes do not match.'
                    );
                    return;
                  }
                  setLockActionBusy(true);
                  try {
                    const check = await verifyAccountPassword(securityPassword);
                    if (!check.ok) {
                      setSecurityError(
                        lang === 'ar' ? 'كلمة مرور الحساب غير صحيحة.' : 'Incorrect account password.'
                      );
                      return;
                    }
                    const updated = await changePasscode(newPin);
                    if (!updated.ok) {
                      setSecurityError(
                        lang === 'ar'
                          ? 'أدخل رمزاً قوياً مكوّناً من 6 أرقام غير متسلسلة أو متكررة.'
                          : 'Enter a strong 6-digit passcode (not repeated or sequential).'
                      );
                      return;
                    }
                    setSecurityPanel('none');
                    setSecurityPassword('');
                    setNewPin('');
                    setConfirmPin('');
                    showToast(
                      lang === 'ar' ? 'تم تحديث رمز الدخول بنجاح.' : 'Passcode updated.',
                      'success'
                    );
                  } finally {
                    setLockActionBusy(false);
                  }
                }}
                className="rounded-2xl bg-[#F8F5FD] dark:bg-[#231A35] border border-[#E5DAF5] dark:border-[#362851] p-4 space-y-3"
              >
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-[#3F3554] dark:text-[#D0C7E2]">
                    {lang === 'ar' ? 'كلمة مرور الحساب (للتحقق)' : 'Account password (to verify)'}
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    value={securityPassword}
                    onChange={(e) => setSecurityPassword(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#140E20] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    dir="ltr"
                    required
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={lang === 'ar' ? 'رمز جديد (6 أرقام)' : 'New 6-digit passcode'}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#140E20] border border-[#DDD5EC] dark:border-[#32264B] text-sm tabular-nums"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    dir="ltr"
                    required
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder={lang === 'ar' ? 'تأكيد الرمز' : 'Confirm passcode'}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#140E20] border border-[#DDD5EC] dark:border-[#32264B] text-sm tabular-nums"
                  />
                </div>
                {securityError && (
                  <p className="text-xs font-semibold text-[#B91C47] dark:text-[#FDA4AF]">
                    {securityError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={lockActionBusy}
                    className="min-h-[38px] px-4 rounded-xl bg-[#4F2987] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {lang === 'ar' ? 'حفظ الرمز' : 'Save Passcode'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecurityPanel('none')}
                    className="min-h-[38px] px-4 rounded-xl tp-glass-btn text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      )}

      {/* C. POINTS & REWARDS */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold text-[#3C3252] dark:text-[#D5CCE6] px-1">
          {t.settings.rewardsSection}
        </h2>
        <button
          type="button"
          onClick={handleRewardsClick}
          className="w-full bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/50 transition-colors flex items-center justify-between gap-4 text-start cursor-pointer shadow-sm"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4F2987] to-[#2E1750] text-[#E4C981] flex items-center justify-center shrink-0">
              <Award className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                {t.settings.rewardsSection}
              </div>
              <p className="text-xs text-[#6D6282] dark:text-[#ACA0C3] mt-0.5 leading-relaxed">
                {isVerifiedMember ? t.settings.rewardsDesc : t.settings.rewardsGuestDesc}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isVerifiedMember && profile && (
              <span className="text-base font-extrabold tabular-nums text-[#4F2987] dark:text-[#E4C981]">
                {profile.points_balance}
              </span>
            )}
            <Chevron className="w-4 h-4 text-[#8E82A6]" />
          </div>
        </button>
      </section>

      {/* D. MORE */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold text-[#3C3252] dark:text-[#D5CCE6] px-1">
          {t.settings.moreSection}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <SettingsLinkCard
            icon={Shield}
            title={t.settings.privacy}
            desc={t.settings.privacyDesc}
            chevron={Chevron}
            onClick={() => navigate('privacy')}
          />
          <SettingsLinkCard
            icon={FileText}
            title={t.settings.terms}
            desc={t.settings.termsDesc}
            chevron={Chevron}
            onClick={() => navigate('terms')}
          />
          <SettingsLinkCard
            icon={Info}
            title={t.settings.about}
            desc={t.settings.aboutDesc}
            chevron={Chevron}
            onClick={() => navigate('about')}
          />
          <SettingsLinkCard
            icon={BookOpen}
            title={t.settings.userGuide}
            desc={t.settings.userGuideDesc}
            chevron={Chevron}
            onClick={() => navigate('guide')}
          />
          {isAuthenticated && isVerifiedMember && (
            <SettingsLinkCard
              icon={Compass}
              title={lang === 'ar' ? 'إعادة جولة التعريف بالتطبيق' : 'Restart App Tutorial'}
              desc={
                lang === 'ar'
                  ? 'شاهد الجولة التفاعلية لشرح الأزرار والمزايا الأساسية من جديد'
                  : 'Replay the interactive walkthrough of key buttons and features'
              }
              chevron={Chevron}
              onClick={startTutorial}
            />
          )}
          <SettingsLinkCard
            icon={Share2}
            title={t.settings.shareApp}
            desc={t.settings.shareAppDesc}
            chevron={Chevron}
            onClick={handleShareApp}
            className="md:col-span-2"
          />
        </div>
      </section>

      {/* E. ACCOUNT */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold text-[#3C3252] dark:text-[#D5CCE6] px-1">
          {t.settings.accountSection}
        </h2>
        <div className="space-y-3">
          <SettingsLinkCard
            icon={Heart}
            title={t.settings.favorites}
            desc={t.settings.favoritesDesc}
            chevron={Chevron}
            onClick={handleFavoritesClick}
          />

          {!isAuthenticated ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SettingsLinkCard
                icon={LogIn}
                title={t.signIn}
                desc={t.settings.loginDesc}
                chevron={Chevron}
                onClick={() => navigate('login', { bypassGate: true })}
              />
              <SettingsLinkCard
                icon={UserPlus}
                title={t.createAccount}
                desc={t.settings.registerDesc}
                chevron={Chevron}
                onClick={() => navigate('register', { bypassGate: true })}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('home', { bypassGate: true });
              }}
              className="w-full min-h-[50px] rounded-2xl bg-white dark:bg-[#191327] border border-[#F0CCD5] dark:border-[#5D2735] text-[#9E2242] dark:text-[#F5A8BA] hover:bg-[#FDF2F4] dark:hover:bg-[#3A1922] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm"
            >
              <LogOut className="w-4 h-4" />
              <span>{t.settings.logout}</span>
            </button>
          )}
        </div>
      </section>

      {/* Application Version */}
      <div className="pt-2 pb-1 text-center text-[11px] font-medium text-[#8E82A6] dark:text-[#7E719A] tabular-nums">
        {lang === 'ar' ? `الإصدار ${appVersion}` : `Version ${appVersion}`}
      </div>

      <StudentQrModal
        open={qrOpen}
        loading={qrLoading}
        mutating={qrMutating}
        revoked={qrRevoked}
        errorMsg={qrError}
        tokenData={qrTokenData}
        onClose={() => setQrOpen(false)}
        onRetry={() => void fetchQrToken('issue')}
        onRegenerate={() => void fetchQrToken('regenerate')}
        onRevoke={() => void handleRevokeQr()}
      />
    </div>
  );
}

function SettingsLinkCard({
  icon: Icon,
  title,
  desc,
  chevron: Chevron,
  onClick,
  className = '',
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  desc: string;
  chevron: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full bg-white dark:bg-[#191327] rounded-2xl p-4 border border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/50 transition-colors flex items-center justify-between gap-3 text-start cursor-pointer shadow-sm ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
            {title}
          </div>
          <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3] truncate mt-0.5">{desc}</div>
        </div>
      </div>
      <Chevron className="w-4 h-4 text-[#8E82A6] shrink-0" />
    </button>
  );
}
