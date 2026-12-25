import { Lock, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function GuestGateSheet() {
  const { guestGateOpen, closeGuestGate, navigate, t } = useApp();

  if (!guestGateOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#140B24]/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-gate-title"
      onClick={closeGuestGate}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-[#191327] rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl border border-[#E7E2F1] dark:border-[#2F2547] animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 rounded-full bg-[#D8D0E8] dark:bg-[#3A2F56] mx-auto mb-4 sm:hidden" />

        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] flex items-center justify-center text-[#4F2987] dark:text-[#D4B46A] shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <button
            type="button"
            onClick={closeGuestGate}
            aria-label={t.common.close}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#6D6282] dark:text-[#B4A9CA] hover:bg-[#F3EEFB] dark:hover:bg-[#261D3B] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <h2
          id="guest-gate-title"
          className="text-lg font-bold text-[#1A1328] dark:text-[#F4EFFB] mb-2"
        >
          {t.brand}
        </h2>
        <p className="text-sm leading-relaxed text-[#4E4364] dark:text-[#C5BCD9] mb-6">
          {t.memberGateText}
        </p>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={() => {
              closeGuestGate();
              navigate('login', { bypassGate: true });
            }}
            className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            {t.signIn}
          </button>
          <button
            type="button"
            onClick={() => {
              closeGuestGate();
              navigate('register', { bypassGate: true });
            }}
            className="flex-1 min-h-[48px] px-5 py-3 rounded-xl border border-[#4F2987]/30 dark:border-[#D4B46A]/40 text-[#4F2987] dark:text-[#E4C981] hover:bg-[#F3EEFB] dark:hover:bg-[#261D3B] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            {t.createAccount}
          </button>
        </div>
      </div>
    </div>
  );
}
