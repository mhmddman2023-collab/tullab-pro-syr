import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Bell,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Home,
  Settings,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useAppLock } from '../context/AppLockContext';
import { markTutorialCompleted } from '../services/dataService';
import {
  TUTORIAL_STEPS,
  formatTutorialStepProgress,
  hasCompletedTutorial,
  saveStoredTutorialState,
  type TutorialStep,
} from '../lib/onboardingTutorial';

const NON_TUTORIAL_ROUTES = new Set([
  'splash',
  'welcome',
  'login',
  'register',
  'forgot-password',
  'verify-email',
  'auth-callback',
]);

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const STEP_ICONS = {
  home: Home,
  bell: Bell,
  bot: Bot,
  user: User,
  award: Award,
  settings: Settings,
} as const;

function findVisibleTargetRect(selectors: string[]): SpotlightRect | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  for (const selector of selectors) {
    const nodes = document.querySelectorAll(selector);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i] as HTMLElement;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        };
      }
    }
  }
  return null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function OnboardingTutorial() {
  const {
    route,
    lang,
    guestGateOpen,
    tutorialManualOpen,
    closeManualTutorial,
  } = useApp();
  const {
    user,
    profile,
    loading: authLoading,
    profileLoading,
    isAuthenticated,
    isVerifiedMember,
    refreshProfile,
  } = useAuth();
  const { status: lockStatus } = useAppLock();

  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1024, height: 768 });
  const autoAttemptedUserRef = useRef<string | null>(null);
  const isAr = lang === 'ar';

  const lockClear = lockStatus === 'disabled' || lockStatus === 'unlocked';
  const eligibleRoute = !NON_TUTORIAL_ROUTES.has(route);
  const userId = user?.id ?? null;

  // Reset auto-attempt tracking when signed out or switching users
  useEffect(() => {
    if (!userId) {
      autoAttemptedUserRef.current = null;
      setOpen(false);
      setFinished(false);
      setStepIndex(0);
    }
  }, [userId]);

  // Auto-launch strictly on first verified login after student data finishes loading
  useEffect(() => {
    if (!isAuthenticated || !isVerifiedMember || !userId) return;
    if (authLoading || profileLoading) return;
    if (!profile || profile.id !== userId) return;
    if (!lockClear || !eligibleRoute || guestGateOpen) return;
    if (autoAttemptedUserRef.current === userId) return;

    if (hasCompletedTutorial(userId, profile.tutorial_completed_at)) {
      autoAttemptedUserRef.current = userId;
      return;
    }

    autoAttemptedUserRef.current = userId;
    const timer = window.setTimeout(() => {
      setStepIndex(0);
      setFinished(false);
      setOpen(true);
    }, 500);

    return () => window.clearTimeout(timer);
  }, [
    isAuthenticated,
    isVerifiedMember,
    userId,
    authLoading,
    profileLoading,
    profile,
    lockClear,
    eligibleRoute,
    guestGateOpen,
  ]);

  // Support manual replay from Settings
  useEffect(() => {
    if (!tutorialManualOpen) return;
    if (!isAuthenticated || !isVerifiedMember || !userId) {
      closeManualTutorial();
      return;
    }
    setStepIndex(0);
    setFinished(false);
    setOpen(true);
    closeManualTutorial();
  }, [tutorialManualOpen, isAuthenticated, isVerifiedMember, userId, closeManualTutorial]);

  // Close if user logs out or locks app while tutorial is open
  useEffect(() => {
    if (!open) return;
    if (!isAuthenticated || !lockClear || !eligibleRoute) {
      setOpen(false);
    }
  }, [open, isAuthenticated, lockClear, eligibleRoute]);

  const currentStep: TutorialStep = TUTORIAL_STEPS[stepIndex] ?? TUTORIAL_STEPS[0];

  const measureTarget = useCallback(() => {
    if (!open || finished) {
      setTargetRect(null);
      return;
    }
    setViewport({ width: window.innerWidth, height: window.innerHeight });
    setTargetRect(findVisibleTargetRect(currentStep.selectors));
  }, [open, finished, currentStep]);

  useLayoutEffect(() => {
    measureTarget();
  }, [measureTarget, route]);

  useEffect(() => {
    if (!open || finished) return;
    const onResize = () => measureTarget();
    const onScroll = () => measureTarget();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    const settleTimer = window.setTimeout(measureTarget, 120);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
      window.clearTimeout(settleTimer);
    };
  }, [open, finished, measureTarget]);

  const persistCompletion = useCallback(
    (status: 'completed' | 'skipped') => {
      if (!userId) return;
      saveStoredTutorialState(userId, status);
      void markTutorialCompleted(userId).then((savedToDb) => {
        if (savedToDb) {
          void refreshProfile();
        }
      });
    },
    [userId, refreshProfile]
  );

  const handleSkip = useCallback(() => {
    persistCompletion('skipped');
    setOpen(false);
    setFinished(false);
    setStepIndex(0);
  }, [persistCompletion]);

  const handleFinish = useCallback(() => {
    persistCompletion('completed');
    setFinished(true);
    setTargetRect(null);
  }, [persistCompletion]);

  const handleCloseAfterFinish = useCallback(() => {
    setOpen(false);
    setFinished(false);
    setStepIndex(0);
  }, []);

  const handleNext = useCallback(() => {
    if (stepIndex >= TUTORIAL_STEPS.length - 1) {
      handleFinish();
      return;
    }
    setStepIndex((prev) => prev + 1);
  }, [stepIndex, handleFinish]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (finished) handleCloseAfterFinish();
        else handleSkip();
      } else if (!finished && e.key === 'ArrowRight') {
        if (isAr) handlePrev();
        else handleNext();
      } else if (!finished && e.key === 'ArrowLeft') {
        if (isAr) handleNext();
        else handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, finished, isAr, handleNext, handlePrev, handleSkip, handleCloseAfterFinish]);

  const cardStyle = useMemo<React.CSSProperties>(() => {
    if (!targetRect || finished) {
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
      };
    }

    const margin = 16;
    const gap = 14;
    const cardWidth = Math.min(340, viewport.width - margin * 2);
    const estCardHeight = 235;

    const targetCenterX = targetRect.left + targetRect.width / 2;
    const left = clamp(
      targetCenterX - cardWidth / 2,
      margin,
      Math.max(margin, viewport.width - cardWidth - margin)
    );

    const spaceBelow = viewport.height - (targetRect.top + targetRect.height) - margin;
    const spaceAbove = targetRect.top - margin;

    let top: number;
    if (spaceBelow >= estCardHeight || (spaceBelow >= spaceAbove && spaceBelow >= 170)) {
      top = clamp(
        targetRect.top + targetRect.height + gap,
        margin,
        Math.max(margin, viewport.height - estCardHeight - margin)
      );
    } else if (spaceAbove >= 170) {
      top = clamp(
        targetRect.top - estCardHeight - gap,
        margin,
        Math.max(margin, viewport.height - estCardHeight - margin)
      );
    } else {
      top = clamp(
        (viewport.height - estCardHeight) / 2,
        margin,
        Math.max(margin, viewport.height - estCardHeight - margin)
      );
    }

    return {
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      width: `${Math.round(cardWidth)}px`,
    };
  }, [targetRect, finished, viewport]);

  if (!open) return null;

  const pad = 6;
  const Icon = STEP_ICONS[currentStep.icon];
  const isLastStep = stepIndex === TUTORIAL_STEPS.length - 1;
  const progressPct = Math.round(((stepIndex + 1) / TUTORIAL_STEPS.length) * 100);
  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'جولة تعريفية بتطبيق طلاب برو' : 'TULLAB PRO onboarding tutorial'}
    >
      {/* Backdrop & Spotlight Cutout */}
      {targetRect && !finished ? (
        <>
          <div
            className="fixed inset-0 pointer-events-auto"
            onClick={handleSkip}
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            className="fixed pointer-events-none rounded-2xl border-2 border-[#E4C981] transition-all duration-200 ease-out"
            style={{
              top: Math.max(2, targetRect.top - pad),
              left: Math.max(2, targetRect.left - pad),
              width: targetRect.width + pad * 2,
              height: targetRect.height + pad * 2,
              boxShadow: '0 0 0 9999px rgba(13, 10, 20, 0.72), 0 0 0 4px rgba(228, 201, 129, 0.25)',
            }}
          />
        </>
      ) : (
        <div
          className="fixed inset-0 bg-[#0D0A14]/75 backdrop-blur-[2px]"
          aria-hidden="true"
          onClick={finished ? handleCloseAfterFinish : undefined}
        />
      )}

      {/* Tutorial Tooltip / Completion Card */}
      <div
        style={cardStyle}
        className="fixed z-[71] w-[min(340px,calc(100vw-32px))] bg-white dark:bg-[#1B142B] rounded-3xl border border-[#E7E2F1] dark:border-[#372A54] shadow-2xl overflow-hidden animate-fade-up"
      >
        {finished ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#ECFDF5] dark:bg-[#143326] text-[#15803D] dark:text-[#6EE7B7] mx-auto flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                {isAr ? 'أنت جاهز للانطلاق!' : "You're All Set!"}
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-[#5C5172] dark:text-[#C5BCD9]">
                {isAr
                  ? 'يمكنك الآن استكشاف العروض ومساعد الدراسة والإشعارات. يمكنك إعادة هذه الجولة في أي وقت من صفحة الإعدادات.'
                  : 'You are ready to explore offers, the study assistant, and notifications. You can replay this tour anytime from Settings.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseAfterFinish}
              className="w-full min-h-[44px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#E4C981]" />
              <span>{isAr ? 'ابدأ الاستخدام' : 'Start Exploring'}</span>
            </button>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {/* Top row: Progress + Skip */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-[#4F2987] dark:text-[#E4C981] tabular-nums">
                {formatTutorialStepProgress(stepIndex, TUTORIAL_STEPS.length, lang)}
              </span>
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6D6282] dark:text-[#ACA0C3] hover:text-[#1A1328] dark:hover:text-white cursor-pointer"
              >
                <span>{isAr ? 'تخطي الجولة' : 'Skip Tutorial'}</span>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Progress bar */}
            <div className="h-1.5 w-full rounded-full bg-[#EFEAF7] dark:bg-[#2B2042] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-l from-[#4F2987] to-[#D4B46A] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Step content */}
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h2 className="text-base font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                  {isAr ? currentStep.titleAr : currentStep.titleEn}
                </h2>
                <p className="text-xs leading-relaxed text-[#4E4364] dark:text-[#C5BCD9]">
                  {isAr ? currentStep.bodyAr : currentStep.bodyEn}
                </p>
                {!targetRect && (isAr ? currentStep.mobileHintAr : currentStep.mobileHintEn) && (
                  <p className="text-[11px] font-semibold text-[#4F2987] dark:text-[#E4C981] pt-1">
                    {isAr ? currentStep.mobileHintAr : currentStep.mobileHintEn}
                  </p>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={stepIndex === 0}
                onClick={handlePrev}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#E0D8EE] dark:border-[#362952] text-[#4E4364] dark:text-[#D5CCE6] disabled:opacity-35 disabled:cursor-not-allowed text-xs font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-[#F5F2FA] dark:hover:bg-[#261D3B] transition-colors"
              >
                <PrevIcon className="w-3.5 h-3.5" />
                <span>{isAr ? 'السابق' : 'Previous'}</span>
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="min-h-[40px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <span>
                  {isLastStep
                    ? isAr
                      ? 'إنهاء'
                      : 'Finish'
                    : isAr
                      ? 'التالي'
                      : 'Next'}
                </span>
                <NextIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
