import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  isValidStudentQrToken,
  type StudentQrTokenPayload,
} from '../../services/studentQrService';

interface StudentQrModalProps {
  open: boolean;
  loading: boolean;
  mutating: 'regenerate' | 'revoke' | null;
  revoked: boolean;
  errorMsg: string;
  tokenData: StudentQrTokenPayload | null;
  onClose: () => void;
  onRetry: () => void;
  onRegenerate: () => void;
  onRevoke: () => void;
}

export function StudentQrModal({
  open,
  loading,
  mutating,
  revoked,
  errorMsg,
  tokenData,
  onClose,
  onRetry,
  onRegenerate,
  onRevoke,
}: StudentQrModalProps) {
  const { t, lang } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderError, setRenderError] = useState(false);

  const validToken = tokenData && isValidStudentQrToken(tokenData.qrToken)
    ? tokenData.qrToken
    : null;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !validToken || !canvasRef.current) {
      setRenderError(false);
      return;
    }

    let cancelled = false;
    setRenderError(false);

    const canvas = canvasRef.current;
    QRCode.toCanvas(
      canvas,
      validToken,
      {
        width: 264,
        margin: 3,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#1A1328',
          light: '#FFFFFF',
        },
      },
      (err) => {
        if (!cancelled) {
          setRenderError(Boolean(err));
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [open, validToken]);

  if (!open) return null;

  const formattedExpiry = (() => {
    if (!tokenData?.expiresAt) return null;
    const parsed = new Date(tokenData.expiresAt);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  })();

  const isBusy = loading || mutating !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D0A14]/70 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-qr-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white dark:bg-[#191327] rounded-3xl border border-[#E7E2F1] dark:border-[#2C2244] shadow-2xl overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="tp-hero-wallpaper px-5 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-[#E4C981]" />
            </div>
            <h2
              id="student-qr-modal-title"
              className="text-base font-extrabold truncate"
            >
              {t.rewards.qrModalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.rewards.qrClose}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-center">
          <p className="text-xs leading-relaxed text-[#5C5172] dark:text-[#B8AECB]">
            {t.rewards.qrModalSubtitle}
          </p>

          {loading ? (
            <div className="w-[264px] h-[264px] mx-auto rounded-2xl bg-[#F6F3FA] dark:bg-[#221936] flex flex-col items-center justify-center gap-3 text-[#4F2987] dark:text-[#E4C981]">
              <Loader2 className="w-8 h-8 animate-spin" />
              <span className="text-xs font-semibold">{t.rewards.qrLoading}</span>
            </div>
          ) : revoked ? (
            <div className="rounded-2xl bg-[#F8F5FC] dark:bg-[#231B36] border border-[#E2D9F0] dark:border-[#362B52] p-6 space-y-3">
              <ShieldOff className="w-10 h-10 text-[#6D6282] dark:text-[#ACA0C3] mx-auto" />
              <p className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                {t.rewards.qrRevokedTitle}
              </p>
              <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] leading-relaxed">
                {t.rewards.qrRevokedDesc}
              </p>
              <button
                type="button"
                disabled={isBusy}
                onClick={onRegenerate}
                className="mt-1 min-h-[44px] px-5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-55 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {mutating === 'regenerate' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>{t.rewards.qrGenerateNew}</span>
              </button>
            </div>
          ) : errorMsg || renderError || !validToken ? (
            <div
              role="alert"
              className="rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F2C7D0] dark:border-[#6A2B3C] p-5 space-y-3"
            >
              <AlertCircle className="w-8 h-8 text-[#9E2242] dark:text-[#F5A8BA] mx-auto" />
              <p className="text-xs font-semibold text-[#8C2038] dark:text-[#F8B4C4] leading-relaxed">
                {errorMsg || t.rewards.qrUnavailable}
              </p>
              <button
                type="button"
                disabled={isBusy}
                onClick={onRetry}
                className="min-h-[42px] px-5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-55 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{t.common.retry}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-white border-2 border-[#E7E2F1] shadow-sm">
                <canvas
                  ref={canvasRef}
                  aria-label={t.rewards.qrCanvasAria}
                  className="w-[240px] h-[240px] sm:w-[264px] sm:h-[264px] block rounded-lg"
                />
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#1F6A41] dark:text-[#8BE0B0]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{t.rewards.qrPrivacyNote}</span>
              </div>

              {formattedExpiry && (
                <p className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3]">
                  {t.rewards.qrValidUntil}:{' '}
                  <span className="font-mono-tabular font-semibold">{formattedExpiry}</span>
                </p>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="space-y-2.5 pt-1">
            {!loading && !revoked && validToken && !errorMsg && !renderError && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRegenerate}
                  className="min-h-[42px] px-3 rounded-xl bg-[#F3EEFB] dark:bg-[#271D3D] hover:bg-[#E7DDF7] dark:hover:bg-[#32254E] disabled:opacity-55 text-[#4F2987] dark:text-[#E4C981] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {mutating === 'regenerate' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{t.rewards.qrRegenerate}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onRevoke}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FDF2F4] dark:bg-[#3A1922] hover:bg-[#F9E3E8] dark:hover:bg-[#4B202C] disabled:opacity-55 text-[#9E2242] dark:text-[#F5A8BA] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {mutating === 'revoke' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldOff className="w-3.5 h-3.5" />
                  )}
                  <span>{t.rewards.qrRevoke}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[46px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-semibold inline-flex items-center justify-center cursor-pointer transition-colors"
            >
              {t.rewards.qrClose}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
