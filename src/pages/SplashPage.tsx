import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from '../components/BrandMark';

export function SplashPage() {
  const { navigate, t } = useApp();
  const { isAuthenticated, hasAccountHistory, loading: authLoading } = useAuth();
  const [leaving, setLeaving] = useState(false);

  const canShowGuestBtn = !authLoading && !isAuthenticated && !hasAccountHistory;

  useEffect(() => {
    let seenWelcome = false;
    try {
      seenWelcome = window.localStorage.getItem('tp-seen-welcome') === '1';
    } catch {
      seenWelcome = false;
    }
    const skipWelcome = seenWelcome || isAuthenticated || hasAccountHistory;
    const fadeTimer = window.setTimeout(() => {
      setLeaving(true);
    }, 4550);
    const navTimer = window.setTimeout(() => {
      navigate(skipWelcome ? 'home' : 'welcome', { bypassGate: true });
    }, 5000);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(navTimer);
    };
  }, [navigate, isAuthenticated, hasAccountHistory]);

  return (
    <div
      className={`min-h-[100dvh] tp-splash-wallpaper flex flex-col items-center justify-center p-6 text-white relative overflow-hidden transition-opacity duration-[450ms] ease-out ${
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
        <p className="tp-splash-tagline mt-4 text-sm text-white/80 max-w-xs leading-relaxed">
          {t.tagline}
        </p>

        <div className="tp-splash-loader mt-10 flex flex-col items-center gap-3">
          <div className="w-32 h-1 rounded-full bg-white/15 overflow-hidden">
            <div className="tp-splash-progress-fill h-full w-full rounded-full bg-[#E4C981]" />
          </div>
          <span className="text-xs text-white/70">{t.splashLoading}</span>
        </div>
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
