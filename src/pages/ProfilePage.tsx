import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  Camera,
  CheckCircle2,
  Edit3,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  Trash2,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  deleteAvatarFile,
  removeAvatar,
  updateUserAvatarUrl,
  updateUserProfile,
  uploadAvatar,
} from '../services/dataService';
import { isValidSafeUrl, toUserFriendlyError } from '../lib/errors';
import type { Language } from '../types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_AVATAR_BYTES = 4 * 1024 * 1024;

export function ProfilePage() {
  const { t, lang, setLang, governorates, universities, faculties, navigate, showToast } = useApp();
  const {
    user,
    profile,
    profileLoading,
    profileError,
    isConfigured,
    refreshProfile,
    signOut,
  } = useAuth();

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [governorateId, setGovernorateId] = useState('');
  const [universityId, setUniversityId] = useState('');
  const [customUniversity, setCustomUniversity] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [major, setMajor] = useState('');
  const [preferredLang, setPreferredLang] = useState<Language>('ar');

  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const fetchedOnMountRef = useRef(false);

  const isAr = lang === 'ar';

  // Fetch the latest real profile record for the authenticated user on mount
  useEffect(() => {
    if (user && isConfigured && !fetchedOnMountRef.current) {
      fetchedOnMountRef.current = true;
      void refreshProfile();
    }
  }, [user, isConfigured, refreshProfile]);

  // Sync editor fields from real profile (never fake values)
  useEffect(() => {
    if (!editing && profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
      setGovernorateId(profile.governorate_id || '');
      setUniversityId(profile.custom_university ? '__other__' : profile.university_id || '');
      setCustomUniversity(profile.custom_university || '');
      setFacultyId(profile.faculty_id || '');
      setMajor(profile.major || '');
      setPreferredLang(profile.preferred_lang === 'en' ? 'en' : 'ar');
    }
  }, [editing, profile]);

  const openEditor = () => {
    const meta = (user?.user_metadata || {}) as Record<string, unknown>;
    const metaStr = (key: string) =>
      typeof meta[key] === 'string' ? (meta[key] as string).trim() : '';

    const nextCustomUni = profile?.custom_university || metaStr('custom_university') || '';
    setFullName(profile?.full_name || metaStr('full_name') || '');
    setPhone(profile?.phone || metaStr('phone') || '');
    setGovernorateId(profile?.governorate_id || metaStr('governorate_id') || '');
    setUniversityId(
      nextCustomUni ? '__other__' : profile?.university_id || metaStr('university_id') || ''
    );
    setCustomUniversity(nextCustomUni);
    setFacultyId(profile?.faculty_id || metaStr('faculty_id') || '');
    setMajor(profile?.major || metaStr('major') || '');
    setPreferredLang(
      profile?.preferred_lang === 'en'
        ? 'en'
        : profile?.preferred_lang === 'ar'
          ? 'ar'
          : lang
    );
    setFeedback(null);
    setEditing(true);
  };

  const filteredUniversities = useMemo(() => {
    if (!governorateId) return universities;
    const matched = universities.filter(
      (u) => u.governorate_id === governorateId || u.is_virtual
    );
    return matched.length > 0 ? matched : universities;
  }, [governorateId, universities]);

  const filteredFaculties = useMemo(() => {
    if (!universityId || universityId === '__other__') return [];
    return faculties.filter((f) => f.university_id === universityId);
  }, [universityId, faculties]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || avatarBusy) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      const msg = isAr
        ? 'اختر صورة بصيغة JPG أو PNG أو WEBP.'
        : 'Choose a JPG, PNG, or WEBP image.';
      setFeedback({ tone: 'error', text: msg });
      showToast(msg, 'error');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      const msg = isAr
        ? 'حجم الصورة يجب ألا يتجاوز 4 ميغابايت.'
        : 'Image size must not exceed 4 MB.';
      setFeedback({ tone: 'error', text: msg });
      showToast(msg, 'error');
      return;
    }

    setAvatarBusy(true);
    setConfirmRemoveAvatar(false);
    setFeedback(null);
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
      const msg = isAr ? 'تم تحديث الصورة الشخصية بنجاح.' : 'Profile picture updated successfully.';
      setFeedback({ tone: 'success', text: msg });
      showToast(msg, 'success');
    } catch (err) {
      const msg = toUserFriendlyError(err, lang);
      setFeedback({ tone: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    if (!user || avatarBusy || !currentAvatar) return;
    setAvatarBusy(true);
    setFeedback(null);
    try {
      await removeAvatar(user.id, profile?.avatar_url);
      await refreshProfile();
      setConfirmRemoveAvatar(false);
      const msg = isAr ? 'تمت إزالة الصورة الشخصية.' : 'Profile picture removed.';
      setFeedback({ tone: 'success', text: msg });
      showToast(msg, 'success');
    } catch (err) {
      const msg = toUserFriendlyError(err, lang);
      setFeedback({ tone: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving || avatarBusy) return;

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      const msg = isAr ? 'يرجى إدخال الاسم الكامل.' : 'Please enter your full name.';
      setFeedback({ tone: 'error', text: msg });
      return;
    }

    const isOtherUniversity = universityId === '__other__';
    const safeGovId = UUID_REGEX.test(governorateId) ? governorateId : null;
    const safeUniId = !isOtherUniversity && UUID_REGEX.test(universityId) ? universityId : null;
    const safeCustomUni = isOtherUniversity ? customUniversity.trim() || null : null;
    const safeFacultyId =
      safeUniId && UUID_REGEX.test(facultyId) && filteredFaculties.some((f) => f.id === facultyId)
        ? facultyId
        : null;

    setSaving(true);
    setFeedback(null);
    try {
      await updateUserProfile(user.id, {
        full_name: trimmedName,
        phone: phone.trim() || null,
        governorate_id: safeGovId,
        university_id: safeUniId,
        custom_university: safeCustomUni,
        faculty_id: safeFacultyId,
        major: major.trim() || null,
        preferred_lang: preferredLang,
      });

      await refreshProfile();
      if (preferredLang !== lang) {
        setLang(preferredLang);
      }

      setEditing(false);
      setFeedback({ tone: 'success', text: t.profile.savedSuccess });
      showToast(t.profile.savedSuccess, 'success');
    } catch (err) {
      const rawErr =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const msg =
        profileError === 'PROFILE_NOT_FOUND' || rawErr === 'PGRST116'
          ? isAr
            ? 'لم يتم العثور على سجل ملف شخصي في قاعدة البيانات لهذا الحساب بعد.'
            : 'No saved profile record was found in the database for this account yet.'
          : toUserFriendlyError(err, lang);
      setFeedback({ tone: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const meta = (user?.user_metadata || {}) as Record<string, unknown>;
  const metaStr = (key: string) =>
    typeof meta[key] === 'string' ? (meta[key] as string).trim() : '';

  const currentAvatar =
    profile?.avatar_url && isValidSafeUrl(profile.avatar_url) ? profile.avatar_url : null;

  const displayName = profile?.full_name?.trim() || metaStr('full_name') || '';
  const displayEmail = profile?.email || user?.email || '';
  const displayPhone = profile?.phone?.trim() || metaStr('phone') || '';

  const effectiveGovId = profile?.governorate_id || metaStr('governorate_id') || '';
  const matchedGov = effectiveGovId ? governorates.find((g) => g.id === effectiveGovId) : undefined;
  const govName = matchedGov ? (isAr ? matchedGov.name_ar : matchedGov.name_en) : '';

  const effectiveUniId = profile?.university_id || metaStr('university_id') || '';
  const effectiveCustomUni =
    profile?.custom_university?.trim() || metaStr('custom_university') || '';
  const matchedUni = effectiveUniId ? universities.find((u) => u.id === effectiveUniId) : undefined;
  const uniName =
    effectiveCustomUni || (matchedUni ? (isAr ? matchedUni.name_ar : matchedUni.name_en) : '');

  const effectiveFacultyId = profile?.faculty_id || metaStr('faculty_id') || '';
  const matchedFaculty = effectiveFacultyId
    ? faculties.find((f) => f.id === effectiveFacultyId)
    : undefined;
  const facultyName = matchedFaculty
    ? isAr
      ? matchedFaculty.name_ar
      : matchedFaculty.name_en
    : '';

  const displayMajor = profile?.major?.trim() || metaStr('major') || '';

  const displayLangLabel =
    profile?.preferred_lang === 'en'
      ? t.settings.english
      : profile?.preferred_lang === 'ar'
        ? t.settings.arabic
        : t.profile.notSpecified;

  const rawCreatedAt = profile?.created_at || user?.created_at || '';
  let displayCreatedAt = '';
  if (rawCreatedAt) {
    const parsedDate = new Date(rawCreatedAt);
    if (!Number.isNaN(parsedDate.getTime())) {
      displayCreatedAt = parsedDate.toLocaleDateString(isAr ? 'ar-SY' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    }
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.profile.title}
        </h1>
        {!editing && (
          <button
            type="button"
            onClick={openEditor}
            className="min-h-[42px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Edit3 className="w-4 h-4" />
            <span>{t.profile.editProfile}</span>
          </button>
        )}
      </div>

      {/* Loading & Error states */}
      {profileLoading && (
        <div
          className="flex items-center gap-2.5 rounded-2xl p-3.5 bg-[#F4F0FA] dark:bg-[#231B36] border border-[#E2DAF0] dark:border-[#362B52] text-xs font-semibold text-[#4F2987] dark:text-[#E4C981]"
          role="status"
        >
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>
            {isAr ? 'جارٍ تحميل بيانات الملف الشخصي...' : 'Loading your profile information...'}
          </span>
        </div>
      )}

      {!profileLoading && profileError && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3.5 bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F0CCD5] dark:border-[#5D2735] text-xs text-[#9E2242] dark:text-[#F5A8BA]"
          role="alert"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed font-semibold">
              {profileError === 'PROFILE_NOT_FOUND'
                ? isAr
                  ? 'لم يتم العثور على سجل ملفك الشخصي في قاعدة البيانات بعد. يتم عرض البيانات الأساسية من جلسة الحساب الحالية.'
                  : 'No saved profile record was found in the database yet. Showing basic details from your current session.'
                : isAr
                  ? 'تعذر تحميل بيانات الملف الشخصي كاملة من الخادم. يرجى المحاولة مرة أخرى.'
                  : 'Could not load your full profile from the server. Please try again.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#2A141B] border border-[#E8BDC8] dark:border-[#6A2B3C] text-[#9E2242] dark:text-[#F5A8BA] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 hover:opacity-90 transition-opacity"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-2xl p-3.5 text-xs font-semibold ${
            feedback.tone === 'success'
              ? 'bg-[#EAF8F1] dark:bg-[#143025] text-[#176944] dark:text-[#7CE0B0] border border-[#BEE8D2] dark:border-[#245944]'
              : 'bg-[#FDF2F4] dark:bg-[#3A1922] text-[#9E2242] dark:text-[#F5A8BA] border border-[#F0CCD5] dark:border-[#5D2735]'
          }`}
          role="status"
        >
          {feedback.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Header Card with Unified Avatar Management */}
      <div className="tp-hero-wallpaper rounded-3xl p-6 text-white space-y-4">
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative shrink-0">
            <div className="w-24 h-24 rounded-3xl bg-white/15 border-2 border-[#E4C981]/50 flex items-center justify-center overflow-hidden">
              {avatarBusy ? (
                <Loader2 className="w-7 h-7 animate-spin text-[#E4C981]" />
              ) : currentAvatar ? (
                <img
                  src={currentAvatar}
                  alt={displayName || displayEmail}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-10 h-10 text-white/80" />
              )}
            </div>

            <button
              type="button"
              disabled={avatarBusy || saving}
              onClick={() => fileRef.current?.click()}
              aria-label={t.profile.changePhoto}
              className="absolute -bottom-2 -end-2 w-9 h-9 rounded-xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] flex items-center justify-center shadow cursor-pointer disabled:opacity-60 transition-colors"
            >
              <Camera className="w-4 h-4" />
            </button>

            {currentAvatar && (
              <button
                type="button"
                disabled={avatarBusy || saving}
                onClick={() => setConfirmRemoveAvatar((prev) => !prev)}
                aria-label={t.profile.removePhoto}
                title={t.profile.removePhoto}
                className="absolute -top-2 -start-2 w-8 h-8 rounded-xl bg-[#2A144A]/90 hover:bg-[#9E2242] border border-white/25 text-white flex items-center justify-center shadow cursor-pointer disabled:opacity-60 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleAvatarUpload}
            />
          </div>

          <div className="text-center sm:text-start flex-1 min-w-0">
            <h2 className="text-xl font-extrabold truncate">
              {displayName || t.profile.notSpecified}
            </h2>
            {displayEmail && (
              <p dir="ltr" className="text-xs text-white/80 mt-0.5 truncate">
                {displayEmail}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-3 text-xs text-[#E4C981]">
              <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
                <Award className="w-4 h-4" />
                {profile?.points_balance ?? 0} {t.home.pointsUnit}
              </span>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <span dir="ltr" className="font-mono-tabular">
                {profile?.referral_code || '—'}
              </span>
            </div>
          </div>
        </div>

        {currentAvatar && confirmRemoveAvatar && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-white/95">
              {isAr
                ? 'هل تريد إزالة صورتك الشخصية والعودة للصورة الافتراضية؟'
                : 'Remove your profile picture and return to the default avatar?'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={avatarBusy}
                onClick={handleAvatarRemove}
                className="min-h-[32px] px-3 rounded-lg bg-[#D64565] hover:bg-[#BE3352] text-white font-bold cursor-pointer disabled:opacity-60 transition-colors"
              >
                {t.profile.confirmRemovePhoto}
              </button>
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => setConfirmRemoveAvatar(false)}
                className="min-h-[32px] px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer transition-colors"
              >
                {t.profile.cancel}
              </button>
            </div>
          </div>
        )}
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="profile-full-name"
                className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
              >
                {t.profile.fullName}
              </label>
              <input
                id="profile-full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="profile-email"
                className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
              >
                {t.profile.email}
              </label>
              <input
                id="profile-email"
                type="email"
                dir="ltr"
                readOnly
                disabled
                value={displayEmail}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#EFEBF7] dark:bg-[#140F20] border border-[#E2DAF0] dark:border-[#2C2244] text-sm text-[#6D6282] dark:text-[#9D91B5] cursor-not-allowed"
              />
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
              >
                {t.profile.phone}
              </label>
              <input
                id="profile-phone"
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+963 9XX XXX XXX"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
              />
            </div>

            <div>
              <label
                htmlFor="profile-lang"
                className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
              >
                {t.profile.preferredLanguage}
              </label>
              <select
                id="profile-lang"
                value={preferredLang}
                onChange={(e) => setPreferredLang(e.target.value === 'en' ? 'en' : 'ar')}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
              >
                <option value="ar">{t.settings.arabic}</option>
                <option value="en">{t.settings.english}</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-governorate"
                className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
              >
                {t.profile.governorate}
              </label>
              <select
                id="profile-governorate"
                value={governorateId}
                onChange={(e) => {
                  setGovernorateId(e.target.value);
                  setUniversityId('');
                  setFacultyId('');
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
              >
                <option value="">{t.common.selectGovernorate}</option>
                {governorates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.name_ar : g.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-university"
                className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
              >
                {t.profile.university}
              </label>
              <select
                id="profile-university"
                value={universityId}
                onChange={(e) => {
                  setUniversityId(e.target.value);
                  setFacultyId('');
                }}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
              >
                <option value="">{t.common.selectUniversity}</option>
                {filteredUniversities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {isAr ? u.name_ar : u.name_en}
                  </option>
                ))}
                <option value="__other__">{t.auth.otherUniversity}</option>
              </select>
            </div>

            {universityId === '__other__' && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="profile-custom-university"
                  className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
                >
                  {t.profile.customUniversity}
                </label>
                <input
                  id="profile-custom-university"
                  type="text"
                  value={customUniversity}
                  onChange={(e) => setCustomUniversity(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
                />
              </div>
            )}

            {filteredFaculties.length > 0 && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="profile-faculty"
                  className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
                >
                  {t.profile.faculty}
                </label>
                <select
                  id="profile-faculty"
                  value={facultyId}
                  onChange={(e) => setFacultyId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
                >
                  <option value="">{t.common.selectFaculty}</option>
                  {filteredFaculties.map((f) => (
                    <option key={f.id} value={f.id}>
                      {isAr ? f.name_ar : f.name_en}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label
                htmlFor="profile-major"
                className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5"
              >
                {t.profile.major}
              </label>
              <input
                id="profile-major"
                type="text"
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                placeholder={isAr ? 'مثال: هندسة المعلوماتية' : 'e.g. Informatics Engineering'}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm text-[#1A1328] dark:text-[#F4EFFB] focus:outline-none focus:border-[#4F2987]"
              />
            </div>
          </div>

          <div className="flex items-start gap-2 text-xs text-[#6D6282] dark:text-[#ACA0C3] bg-[#F8F5FC] dark:bg-[#221936] rounded-xl p-3">
            <Shield className="w-4 h-4 shrink-0 mt-0.5 text-[#4F2987] dark:text-[#E4C981]" />
            <span>{t.profile.protectedNote}</span>
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={saving || avatarBusy}
              className="flex-1 min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? t.profile.saving : t.profile.saveChanges}</span>
            </button>
            <button
              type="button"
              disabled={saving || avatarBusy}
              onClick={() => {
                setEditing(false);
                setFeedback(null);
              }}
              className="min-h-[48px] px-6 rounded-xl border border-[#DDD5EC] dark:border-[#32264B] text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {t.profile.cancel}
            </button>
          </div>
        </form>
      ) : (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] divide-y divide-[#F0ECF7] dark:divide-[#2A2040]">
          <InfoRow label={t.profile.fullName} value={displayName || t.profile.notSpecified} />
          <InfoRow
            label={t.profile.email}
            value={displayEmail || t.profile.notSpecified}
            ltr={Boolean(displayEmail)}
          />
          <InfoRow
            label={t.profile.phone}
            value={displayPhone || t.profile.notSpecified}
            ltr={Boolean(displayPhone)}
          />
          <InfoRow label={t.profile.governorate} value={govName || t.profile.notSpecified} />
          <InfoRow label={t.profile.university} value={uniName || t.profile.notSpecified} />
          <InfoRow label={t.profile.faculty} value={facultyName || t.profile.notSpecified} />
          <InfoRow label={t.profile.major} value={displayMajor || t.profile.notSpecified} />
          <InfoRow label={t.profile.preferredLanguage} value={displayLangLabel} />
          <InfoRow
            label={t.profile.accountCreated}
            value={displayCreatedAt || t.profile.notSpecified}
          />
          <InfoRow
            label={t.profile.points}
            value={`${profile?.points_balance ?? 0} ${t.home.pointsUnit}`}
          />
          <InfoRow label={t.profile.referralCode} value={profile?.referral_code || '—'} ltr mono />
        </div>
      )}

      <button
        type="button"
        onClick={async () => {
          await signOut();
          navigate('home', { bypassGate: true });
        }}
        className="w-full min-h-[48px] rounded-xl border border-[#F0CCD5] dark:border-[#5D2735] text-[#9E2242] dark:text-[#F5A8BA] hover:bg-[#FDF2F4] dark:hover:bg-[#3A1922] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>{t.auth.signOut}</span>
      </button>
    </div>
  );
}

function InfoRow({
  label,
  value,
  ltr,
  mono,
}: {
  label: string;
  value: string;
  ltr?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="py-3.5 flex items-center justify-between gap-4">
      <span className="text-xs font-semibold text-[#6D6282] dark:text-[#ACA0C3] shrink-0">
        {label}
      </span>
      <span
        dir={ltr ? 'ltr' : undefined}
        className={`text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] text-end truncate ${
          mono ? 'font-mono-tabular' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}
