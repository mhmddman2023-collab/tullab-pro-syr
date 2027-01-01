import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Home,
  Tag,
  Newspaper,
  Settings,
  User,
  Heart,
  GraduationCap,
  Award,
  MessageSquareWarning,
  ClipboardCheck,
  Info,
  BookOpen,
  Sun,
  Moon,
  Globe,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from './BrandMark';
import { AiRobotIcon } from './AiRobotIcon';
import { VoiceAssistantSheet } from './VoiceAssistantSheet';
import {
  preloadArabicTtsIfCached,
  releaseSharedAudio,
  unlockSharedAudio,
} from '../services/arabicTtsEngine';
import { isValidSafeUrl } from '../lib/errors';
import { formatUnreadBadge } from '../lib/onboardingTutorial';
import type { RouteId } from '../types';

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const {
    route,
    navigate,
    openOffers,
    t,
    lang,
    setLang,
    theme,
    setTheme,
    openGuestGate,
    unreadNotificationsCount,
  } = useApp();
  const { isVerifiedMember, profile, isAuthenticated, session } = useAuth();
  const hasValidSession = Boolean(isAuthenticated && session?.user?.id);
  const unreadBadgeLabel = isVerifiedMember
    ? formatUnreadBadge(unreadNotificationsCount)
    : null;

  const [voiceOpen, setVoiceOpen] = useState(false);
  const [holdingRobot, setHoldingRobot] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const HOLD_DURATION_MS = 1000;

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setHoldingRobot(false);
  }, []);

  const handleCloseVoice = useCallback(() => {
    setVoiceOpen(false);
  }, []);

  // Immediately stop active voice/audio and close assistant when signed out
  useEffect(() => {
    if (hasValidSession) return;
    clearHoldTimer();
    longPressFiredRef.current = false;
    setVoiceOpen(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (
          window.speechSynthesis.speaking ||
          window.speechSynthesis.pending ||
          window.speechSynthesis.paused
        ) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // Ignore browser cancel errors
      }
    }
    releaseSharedAudio();
  }, [hasValidSession, clearHoldTimer]);

  const beginHold = useCallback(() => {
    if (voiceOpen || holdTimerRef.current !== null) return;
    if (!hasValidSession) {
      longPressFiredRef.current = false;
      clearHoldTimer();
      return;
    }
    // Unlock HTML audio & speechSynthesis synchronously inside the user gesture for iPhone Safari / Android Chrome
    unlockSharedAudio();
    longPressFiredRef.current = false;
    setHoldingRobot(true);
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      longPressFiredRef.current = true;
      setHoldingRobot(false);
      setVoiceOpen(true);
    }, HOLD_DURATION_MS);
  }, [voiceOpen, hasValidSession, clearHoldTimer]);

  const startHoldTimer = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      beginHold();
    },
    [beginHold]
  );

  const handleRobotKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.repeat) return;
      if (e.key === 'Enter' || e.key === ' ') {
        beginHold();
      }
    },
    [beginHold]
  );

  const handleRobotKeyUp = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        clearHoldTimer();
      }
    },
    [clearHoldTimer]
  );

  const handleRobotClick = useCallback(() => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    if (!hasValidSession) {
      clearHoldTimer();
      openGuestGate();
      return;
    }
    unlockSharedAudio();
    navigate('study');
  }, [hasValidSession, clearHoldTimer, openGuestGate, navigate]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  // Warm cached Arabic voice model in the background during idle time for signed-in students
  useEffect(() => {
    if (!hasValidSession || lang !== 'ar' || typeof window === 'undefined') return;
    const win = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | null = null;
    let timerId: number | null = null;

    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(() => {
        void preloadArabicTtsIfCached();
      }, { timeout: 2500 });
    } else {
      timerId = window.setTimeout(() => {
        void preloadArabicTtsIfCached();
      }, 1500);
    }

    return () => {
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [hasValidSession, lang]);

  const sideNavItems: Array<{
    id: RouteId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    action?: () => void;
  }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'offers', label: t.nav.offers, icon: Tag, action: () => openOffers({ category: 'all' }) },
    { id: 'news', label: t.nav.news, icon: Newspaper },
    { id: 'universities', label: t.nav.universities, icon: GraduationCap },
    { id: 'quizzes', label: t.nav.quizzes, icon: ClipboardCheck },
    { id: 'favorites', label: t.nav.favorites, icon: Heart },
    { id: 'rewards', label: t.nav.rewards, icon: Award },
    { id: 'complaints', label: t.nav.complaints, icon: MessageSquareWarning },
    { id: 'notifications', label: t.nav.notifications, icon: Bell },
    { id: 'settings', label: t.nav.settings, icon: Settings },
    { id: 'guide', label: t.nav.guide, icon: BookOpen },
    { id: 'about', label: t.nav.about, icon: Info },
  ];

  const handleProfileClick = () => {
    if (!isAuthenticated) {
      openGuestGate();
    } else if (!isVerifiedMember) {
      navigate('verify-email', { bypassGate: true });
    } else {
      navigate('profile');
    }
  };

  const avatarUrl =
    profile?.avatar_url && isValidSafeUrl(profile.avatar_url) ? profile.avatar_url : null;

  return (
    <div className="min-h-[100dvh] flex flex-col lg:flex-row bg-[#F6F5F9] dark:bg-[#0D0A14] tp-lattice-bg">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 lg:fixed lg:inset-y-0 lg:start-0 tp-glass-strong border-e border-[#E7E2F1]/80 dark:border-[#2C2144]/80 z-30">
        <div className="tp-hero-wallpaper px-5 py-6 text-white">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-3 text-start cursor-pointer w-full"
          >
            <BrandMark size={44} variant="gold" className="shrink-0" />
            <div className="min-w-0">
              <div className="text-base font-extrabold leading-tight truncate">{t.brand}</div>
              <div className="text-[11px] tracking-[0.14em] text-[#E4C981] truncate">
                {t.brandEn}
              </div>
            </div>
          </button>
        </div>

        {/* Featured AI Study Assistant Robot Launcher inside Desktop Sidebar */}
        <div className="px-3 pt-4 pb-2">
          <button
            type="button"
            data-tour="study-desktop"
            onClick={handleRobotClick}
            onPointerDown={startHoldTimer}
            onPointerUp={clearHoldTimer}
            onPointerLeave={clearHoldTimer}
            onPointerCancel={clearHoldTimer}
            onKeyDown={handleRobotKeyDown}
            onKeyUp={handleRobotKeyUp}
            onBlur={clearHoldTimer}
            onContextMenu={(e) => {
              if (holdingRobot || longPressFiredRef.current) e.preventDefault();
            }}
            title={t.voice.holdHint}
            className={`tp-robot-btn w-full rounded-2xl p-3 flex items-center gap-3 text-start transition-all cursor-pointer border select-none touch-none ${
              route === 'study'
                ? 'bg-gradient-to-l from-[#3D1F69] to-[#5C329A] text-white border-[#D4B46A] shadow-md'
                : 'bg-gradient-to-l from-[#2E1750] to-[#4F2987] text-white border-transparent hover:shadow-md'
            }`}
          >
            <div className="relative w-11 h-11 rounded-full bg-white/10 border border-[#E4C981]/50 flex items-center justify-center shrink-0">
              {holdingRobot && (
                <svg
                  className="absolute -inset-1 w-[52px] h-[52px] -rotate-90 pointer-events-none"
                  viewBox="0 0 88 88"
                >
                  <circle
                    cx="44"
                    cy="44"
                    r="40"
                    fill="none"
                    stroke="#E4C981"
                    strokeWidth="4"
                    strokeLinecap="round"
                    className="tp-hold-ring-progress"
                  />
                </svg>
              )}
              <AiRobotIcon size={34} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold leading-tight truncate">{t.nav.study}</div>
              <div className="text-[11px] text-[#E4C981] truncate mt-0.5">
                {holdingRobot
                  ? t.voice.holdHint
                  : lang === 'ar'
                    ? 'تلخيص واختبارات ذكية'
                    : 'Smart summaries & quizzes'}
              </div>
            </div>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
          {sideNavItems.map(({ id, label, icon: Icon, action }) => {
            const active = route === id;
            const tourAttr =
              id === 'home'
                ? 'home-desktop'
                : id === 'rewards'
                  ? 'rewards-desktop'
                  : id === 'settings'
                    ? 'settings-desktop'
                    : id === 'notifications'
                      ? 'notifications-desktop'
                      : undefined;
            return (
              <button
                key={id}
                type="button"
                data-tour={tourAttr}
                onClick={action ?? (() => navigate(id))}
                className={`w-full min-h-[40px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#EFE9F9] dark:bg-[#291E42] text-[#4F2987] dark:text-[#E4C981] font-semibold'
                    : 'text-[#4E4364] dark:text-[#BDB4CE] hover:bg-[#F5F2FA] dark:hover:bg-[#1F1731]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate flex-1 text-start">{label}</span>
                {id === 'notifications' && unreadBadgeLabel && (
                  <span
                    aria-label={
                      lang === 'ar'
                        ? `${unreadNotificationsCount} إشعار غير مقروء`
                        : `${unreadNotificationsCount} unread notifications`
                    }
                    className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#D6284F] text-white text-[10px] font-extrabold leading-none inline-flex items-center justify-center tabular-nums shrink-0"
                  >
                    {unreadBadgeLabel}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#ECE7F4] dark:border-[#261D3A] space-y-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#F5F2FA] dark:bg-[#201833] text-[#3D1F69] dark:text-[#DFD8EB] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#EAE2F7] dark:hover:bg-[#2B2042] transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              aria-label={theme === 'light' ? t.settings.dark : t.settings.light}
              className="min-w-[38px] min-h-[38px] rounded-xl bg-[#F5F2FA] dark:bg-[#201833] text-[#3D1F69] dark:text-[#E4C981] flex items-center justify-center hover:bg-[#EAE2F7] dark:hover:bg-[#2B2042] transition-colors cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>

          <button
            type="button"
            onClick={handleProfileClick}
            className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-[#E7E2F1] dark:border-[#2D2344] flex items-center gap-3 hover:bg-[#F7F4FC] dark:hover:bg-[#1F1731] transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-[#EFE9F9] dark:bg-[#2D2146] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center overflow-hidden shrink-0">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={profile?.full_name || ''}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 text-start flex-1">
              <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                {isVerifiedMember && profile ? profile.full_name : t.guestBadge}
              </div>
              <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3] truncate">
                {isVerifiedMember ? t.verifiedMember : t.signIn}
              </div>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:ms-64 xl:ms-72 min-w-0">
        {/* Deep Purple Geometric Top Header */}
        <header className="sticky top-0 z-30 tp-hero-wallpaper tp-glass-header text-white shadow-[0_8px_28px_rgba(33,16,58,0.22)]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="flex items-center gap-2.5 text-start cursor-pointer min-w-0 lg:hidden"
            >
              <BrandMark size={38} variant="gold" className="shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-extrabold leading-tight truncate">{t.brand}</div>
                <div className="text-[10px] tracking-[0.14em] text-[#E4C981] truncate">
                  {t.brandEn}
                </div>
              </div>
            </button>

            <div className="hidden lg:flex items-center gap-2 text-sm text-white/85 min-w-0">
              <span className="font-semibold text-white truncate">
                {(route.startsWith('category-')
                  ? t.directory.categories[
                      route.slice('category-'.length) as keyof typeof t.directory.categories
                    ]
                  : t.nav[route as keyof typeof t.nav]) || t.brand}
              </span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="text-xs text-[#E4C981] whitespace-nowrap">
                {isVerifiedMember ? t.verifiedMember : t.guestBadge}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-tour="notifications-header"
                onClick={() => navigate('notifications')}
                aria-label={
                  unreadBadgeLabel
                    ? lang === 'ar'
                      ? `${t.nav.notifications} (${unreadNotificationsCount} غير مقروء)`
                      : `${t.nav.notifications} (${unreadNotificationsCount} unread)`
                    : t.nav.notifications
                }
                className="relative w-10 h-10 rounded-full bg-white/92 dark:bg-white/90 text-[#3D1F69] hover:bg-white backdrop-blur-md flex items-center justify-center transition-all cursor-pointer shadow-[0_4px_14px_rgba(20,8,40,0.18)] border border-white/60 active:scale-95"
              >
                <Bell className="w-[18px] h-[18px]" />
                {unreadBadgeLabel && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D6284F] text-white text-[10px] font-extrabold leading-none inline-flex items-center justify-center tabular-nums border-2 border-[#2E1750] shadow-sm pointer-events-none"
                  >
                    {unreadBadgeLabel}
                  </span>
                )}
              </button>
              <button
                type="button"
                data-tour="profile-header"
                onClick={handleProfileClick}
                aria-label={t.nav.profile}
                className="w-10 h-10 rounded-full bg-white/92 dark:bg-white/90 text-[#3D1F69] hover:bg-white backdrop-blur-md flex items-center justify-center transition-all cursor-pointer shadow-[0_4px_14px_rgba(20,8,40,0.18)] border border-white/60 overflow-hidden active:scale-95"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={profile?.full_name || ''}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-[18px] h-[18px]" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-32 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Floating Sculpted Concave Bottom Navigation Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-3.5 pb-safe">
        <nav
          aria-label={lang === 'ar' ? 'التنقل الرئيسي' : 'Main navigation'}
          className="pointer-events-auto relative w-full max-w-[420px] mx-auto mb-0.5 h-[72px]"
        >
          {/* Distortion-free 3-part glass pill surface with seamless circular center cradle */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-stretch drop-shadow-[0_10px_26px_rgba(72,42,120,0.13)] dark:drop-shadow-[0_14px_30px_rgba(0,0,0,0.52)]"
          >
            {/* Left Rounded Wing */}
            <div className="flex-1 tp-glass-nav-wing rounded-s-[36px] border-y border-s border-[#E3DCEF]/90 dark:border-[#3A2C59]/85" />

            {/* Fixed-aspect Center Concave Cradle SVG */}
            <svg
              width="140"
              height="72"
              viewBox="0 0 140 72"
              fill="none"
              className="w-[140px] h-[72px] shrink-0 -mx-[1px] relative z-[1]"
            >
              <defs>
                <linearGradient id="tpNotchTopStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#E3DCEF" />
                  <stop offset="22%" stopColor="#D9C3B0" />
                  <stop offset="50%" stopColor="#D6C6E8" />
                  <stop offset="78%" stopColor="#D9C3B0" />
                  <stop offset="100%" stopColor="#E3DCEF" />
                </linearGradient>
                <linearGradient id="tpNotchBottomStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#E3DCEF" />
                  <stop offset="50%" stopColor="#DEC9B2" />
                  <stop offset="100%" stopColor="#E3DCEF" />
                </linearGradient>
                <linearGradient id="tpNotchTopStrokeDark" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#3A2C59" />
                  <stop offset="50%" stopColor="#5C4488" />
                  <stop offset="100%" stopColor="#3A2C59" />
                </linearGradient>
              </defs>

              {/* Light Mode Fill & Rim Strokes */}
              <g className="dark:hidden">
                <path
                  d="M 0 0 L 8 0 C 28 0, 31 42.5, 70 42.5 C 109 42.5, 112 0, 132 0 L 140 0 L 140 72 L 0 72 Z"
                  fill="rgba(255, 255, 255, 0.90)"
                />
                <path
                  d="M 0 0.5 L 8 0.5 C 28 0.5, 31 42.5, 70 42.5 C 109 42.5, 112 0.5, 132 0.5 L 140 0.5"
                  stroke="url(#tpNotchTopStroke)"
                  strokeWidth="1"
                  fill="none"
                />
                <path
                  d="M 0 71.5 L 140 71.5"
                  stroke="url(#tpNotchBottomStroke)"
                  strokeWidth="1"
                  fill="none"
                />
              </g>

              {/* Dark Mode Fill & Rim Strokes */}
              <g className="hidden dark:block">
                <path
                  d="M 0 0 L 8 0 C 28 0, 31 42.5, 70 42.5 C 109 42.5, 112 0, 132 0 L 140 0 L 140 72 L 0 72 Z"
                  fill="rgba(23, 17, 38, 0.88)"
                />
                <path
                  d="M 0 0.5 L 8 0.5 C 28 0.5, 31 42.5, 70 42.5 C 109 42.5, 112 0.5, 132 0.5 L 140 0.5"
                  stroke="url(#tpNotchTopStrokeDark)"
                  strokeWidth="1"
                  fill="none"
                />
                <path
                  d="M 0 71.5 L 140 71.5"
                  stroke="#3A2C59"
                  strokeWidth="1"
                  fill="none"
                />
              </g>
            </svg>

            {/* Right Rounded Wing */}
            <div className="flex-1 tp-glass-nav-wing rounded-e-[36px] border-y border-e border-[#E3DCEF]/90 dark:border-[#3A2C59]/85" />
          </div>

          {/* Soft diffuse purple halo tucked beneath the center orb inside the dip */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[18px] left-1/2 -translate-x-1/2 w-[84px] h-[44px] rounded-full bg-[radial-gradient(ellipse_at_top,rgba(98,54,172,0.34)_0%,rgba(128,84,198,0.16)_50%,transparent_80%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(156,114,236,0.34)_0%,rgba(156,114,236,0.12)_52%,transparent_80%)] z-[2]"
          />

          {/* Five Navigation Destinations */}
          <div className="relative z-10 h-full grid grid-cols-5 items-end px-3">
            <MobileTab
              active={route === 'home'}
              label={t.nav.home}
              icon={Home}
              tourId="home-mobile"
              onClick={() => navigate('home')}
            />
            <MobileTab
              active={route === 'news'}
              label={t.nav.news}
              icon={Newspaper}
              labelLift
              onClick={() => navigate('news')}
            />

            {/* Center Floating Jewel Orb + Robot + Label */}
            <div className="flex flex-col items-center justify-end h-full relative pb-[8px]">
              <button
                type="button"
                data-tour="study-mobile"
                onClick={handleRobotClick}
                onPointerDown={startHoldTimer}
                onPointerUp={clearHoldTimer}
                onPointerLeave={clearHoldTimer}
                onPointerCancel={clearHoldTimer}
                onKeyDown={handleRobotKeyDown}
                onKeyUp={handleRobotKeyUp}
                onBlur={clearHoldTimer}
                onContextMenu={(e) => {
                  if (holdingRobot || longPressFiredRef.current) e.preventDefault();
                }}
                aria-label={`${t.nav.study} — ${t.voice.holdHint}`}
                title={t.voice.holdHint}
                className={`tp-robot-btn absolute -top-[36px] left-1/2 -translate-x-1/2 w-[74px] h-[74px] rounded-full p-[3px] select-none touch-none bg-[conic-gradient(from_320deg,#F5E4BE_0deg,#EFEAF8_90deg,#BFA4E4_180deg,#E6D6FF_245deg,#F0D9A8_315deg,#F5E4BE_360deg)] shadow-[0_12px_28px_rgba(91,58,194,0.42),0_4px_12px_rgba(154,127,240,0.34),0_0_20px_rgba(154,127,240,0.28)] transition-all duration-200 ease-out hover:scale-[1.04] hover:shadow-[0_14px_32px_rgba(91,58,194,0.50),0_0_26px_rgba(154,127,240,0.38)] active:scale-95 active:shadow-[0_6px_16px_rgba(91,58,194,0.36)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E4C981] focus-visible:ring-offset-2 ${
                  route === 'study' ? 'scale-[1.03]' : ''
                }`}
              >
                {holdingRobot && (
                  <svg
                    className="absolute -inset-[5px] w-[84px] h-[84px] -rotate-90 pointer-events-none z-10"
                    viewBox="0 0 88 88"
                  >
                    <circle
                      cx="44"
                      cy="44"
                      r="40"
                      fill="none"
                      stroke="#E4C981"
                      strokeWidth="4"
                      strokeLinecap="round"
                      className="tp-hold-ring-progress"
                    />
                  </svg>
                )}
                <div className="w-full h-full rounded-full flex items-center justify-center bg-[linear-gradient(145deg,#9A7FF0_0%,#7655D9_50%,#5B3AC2_100%)] shadow-[inset_0_2px_6px_rgba(255,255,255,0.28),inset_0_-4px_10px_rgba(38,16,86,0.36)]">
                  <AiRobotIcon size={50} />
                </div>
              </button>
              <span
                className={`text-[11.5px] font-bold whitespace-nowrap leading-none max-w-full truncate ${
                  route === 'study'
                    ? 'text-[#5B28A8] dark:text-[#E4C981]'
                    : 'text-[#6F6580] dark:text-[#B4A7C7]'
                }`}
              >
                {lang === 'ar' ? 'المساعد' : 'Assistant'}
              </span>
            </div>

            <MobileTab
              active={route === 'settings'}
              label={t.nav.settings}
              icon={Settings}
              tourId="settings-mobile"
              onClick={() => navigate('settings')}
            />
            <MobileTab
              active={route === 'complaints'}
              label={t.nav.complaints}
              icon={MessageSquareWarning}
              labelLift
              onClick={() => navigate('complaints')}
            />
          </div>
        </nav>
      </div>

      <VoiceAssistantSheet open={voiceOpen && hasValidSession} onClose={handleCloseVoice} />
    </div>
  );
}

function MobileTab({
  active,
  label,
  icon: Icon,
  labelLift = false,
  tourId,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  labelLift?: boolean;
  tourId?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-tour={tourId}
      onClick={onClick}
      className={`h-full pt-2.5 pb-[6px] flex flex-col items-center justify-end gap-[5px] transition-colors cursor-pointer ${
        active
          ? 'text-[#5B28A8] dark:text-[#E4C981]'
          : 'text-[#6F6580] dark:text-[#B0A3C2] hover:text-[#4F2987] dark:hover:text-white'
      }`}
    >
      <Icon className={`w-[22px] h-[22px] ${active ? 'stroke-[2.2]' : 'stroke-[1.8]'}`} />
      <span
        className={`text-[11.5px] whitespace-nowrap leading-none max-w-full truncate px-0.5 ${
          labelLift ? '-translate-y-[2.5px]' : ''
        } ${active ? 'font-bold' : 'font-semibold'}`}
      >
        {label}
      </span>
      <span
        aria-hidden="true"
        className={`w-[22px] h-[4px] rounded-full mt-[1px] transition-opacity ${
          active ? 'bg-[#5B28A8] dark:bg-[#E4C981] opacity-100' : 'opacity-0'
        }`}
      />
    </button>
  );
}
