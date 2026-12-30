import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from '../components/BrandMark';

const MIN_SPLASH_MS = 1100;
const MAX_SPLASH_MS = 4720;
const FADE_OUT_MS = 280;

export function SplashPage() {
  const { navigate, t } = useApp();
  const { isAuthenticated, hasAccountHistory, loading: authLoading } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const [minDelayDone, setMinDelayDone] = useState(false);
  const [maxTimeoutHit, setMaxTimeoutHit] = useState(false);
  const transitionedRef = useRef(false);
  const navTimerRef = useRef<number | null>(null);

  const canShowGuestBtn = !authLoading && !isAuthenticated && !hasAccountHistory;

  useEffect(() => {
    const minTimer = window.setTimeout(() => setMinDelayDone(true), MIN_SPLASH_MS);
    const maxTimer = window.setTimeout(() => setMaxTimeoutHit(true), MAX_SPLASH_MS);
    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const ready = (minDelayDone && !authLoading) || maxTimeoutHit;
    if (!ready || transitionedRef.current) return;
    transitionedRef.current = true;

    let seenWelcome = false;
    try {
      seenWelcome = window.localStorage.getItem('tp-seen-welcome') === '1';
    } catch {
      seenWelcome = false;
    }
    const skipWelcome = seenWelcome || isAuthenticated || hasAccountHistory;
    setLeaving(true);
    navTimerRef.current = window.setTimeout(() => {
      navTimerRef.current = null;
      navigate(skipWelcome ? 'home' : 'welcome', { bypassGate: true });
    }, FADE_OUT_MS);
  }, [minDelayDone, maxTimeoutHit, authLoading, isAuthenticated, hasAccountHistory, navigate]);

  return (
    <div
      className={`min-h-[100dvh] tp-splash-wallpaper flex flex-col items-center justify-center p-6 text-white relative overflow-hidden transition-opacity duration-[280ms] ease-out ${
        leaving ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center text-center">
        <div className="tp-splash-logo mb-6 p-3 rounded-full bg-white/5 backdrop-blur-sm border border-[#E4C981]/25 shadow-2xl">
          <BrandMark size={92} variant="gold" />
        </div>
        <h1 className="tp-splash-title-ar text-3xl sm:text-4xl font-extrabold tracking-tight text-white mb-2">
          {t.brand}
        </h1>
        <p className="tp-splash-title-en text-sm sm:text-base font-medium tracking-[0.18em] text-[#E4C981] uppercase">
          {t.brandEn}
        </p>
      </div>

      {canShowGuestBtn && (
        <button
          type="button"
          onClick={() => navigate('home', { bypassGate: true })}
          className="tp-splash-loader absolute bottom-8 text-xs font-medium text-white/75 hover:text-white underline underline-offset-4 cursor-pointer min-h-[40px] px-4"
        >
          {t.startExploring}
        </button>
      )}
    </div>
  );
}
