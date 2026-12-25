import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function ToastBanner() {
  const { toast, dismissToast } = useApp();
  if (!toast) return null;

  const toneClasses =
    toast.tone === 'success'
      ? 'bg-[#1D3B2A] text-white border-[#2E6245]'
      : toast.tone === 'error'
        ? 'bg-[#4E1B24] text-white border-[#7A2A38]'
        : 'bg-[#2E1750] text-white border-[#4F2987]';

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'error'
        ? AlertCircle
        : Info;

  return (
    <div className="fixed top-4 left-4 right-4 z-[60] flex justify-center pointer-events-none">
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto max-w-md w-full rounded-2xl border px-4 py-3 shadow-xl flex items-center gap-3 animate-fade-up ${toneClasses}`}
      >
        <Icon className="w-5 h-5 shrink-0" />
        <p className="text-sm font-medium flex-1 leading-snug">{toast.text}</p>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="إغلاق"
          className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
