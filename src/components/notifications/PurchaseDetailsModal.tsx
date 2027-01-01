import { useEffect, useState } from 'react';
import { Check, Copy, ReceiptText, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  formatPurchaseTimestamp,
  formatSypAmount,
  type PurchaseNotificationDetails,
} from '../../lib/purchaseNotification';
import type { NotificationRecord } from '../../types';

interface PurchaseDetailsModalProps {
  notification: NotificationRecord | null;
  details: PurchaseNotificationDetails | null;
  onClose: () => void;
}

export function PurchaseDetailsModal({
  notification,
  details,
  onClose,
}: PurchaseDetailsModalProps) {
  const { lang, t, showToast } = useApp();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!notification || !details) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notification, details, onClose]);

  if (!notification || !details) return null;

  const isAr = lang === 'ar';
  const title = isAr ? notification.title_ar : notification.title_en || notification.title_ar;
  const body = isAr ? notification.body_ar : notification.body_en || notification.body_ar;
  const timestamp = formatPurchaseTimestamp(
    details.purchasedAt || notification.created_at,
    lang
  );

  const handleCopyRef = async () => {
    try {
      await navigator.clipboard.writeText(details.invoiceReference);
      setCopied(true);
      showToast(
        isAr ? 'تم نسخ رقم الفاتورة.' : 'Invoice reference copied.',
        'success'
      );
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(details.invoiceReference, 'info');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0D0A14]/70 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="purchase-receipt-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#191327] rounded-3xl border border-[#E7E2F1] dark:border-[#2C2244] shadow-2xl overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tp-hero-wallpaper px-5 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ReceiptText className="w-5 h-5 text-[#E4C981]" />
            </div>
            <div className="min-w-0">
              <h2 id="purchase-receipt-title" className="text-base font-extrabold truncate">
                {isAr ? 'تفاصيل عملية الشراء' : 'Purchase Details'}
              </h2>
              {timestamp && (
                <p className="text-[11px] text-white/75 truncate">{timestamp}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">{title}</h3>
            <p className="text-xs leading-relaxed text-[#5C5172] dark:text-[#C5BCD9] whitespace-pre-line">
              {body}
            </p>
          </div>

          <div className="rounded-2xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#E7E2F1] dark:border-[#2C2244] divide-y divide-[#ECE7F4] dark:divide-[#261D3A] text-xs">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-[#6D6282] dark:text-[#ACA0C3]">
                {isAr ? 'المتجر' : 'Merchant'}
              </span>
              <span className="font-bold text-[#1A1328] dark:text-[#F4EFFB] text-end">
                {details.merchantName}
              </span>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <span className="text-[#6D6282] dark:text-[#ACA0C3]">
                {t.notifications.invoiceRefLabel}
              </span>
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  dir="ltr"
                  className="font-mono-tabular font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate"
                >
                  {details.invoiceReference}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyRef()}
                  aria-label={isAr ? 'نسخ رقم الفاتورة' : 'Copy invoice reference'}
                  className="w-7 h-7 rounded-lg bg-white dark:bg-[#1F1731] border border-[#DDD5EC] dark:border-[#362952] text-[#4F2987] dark:text-[#E4C981] inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {details.originalAmount !== null && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#6D6282] dark:text-[#ACA0C3]">
                  {t.notifications.originalAmountLabel}
                </span>
                <span dir="ltr" className="font-mono-tabular font-semibold text-[#1A1328] dark:text-[#F4EFFB]">
                  {formatSypAmount(details.originalAmount, lang)}
                </span>
              </div>
            )}

            {details.discountAmount !== null && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#6D6282] dark:text-[#ACA0C3]">
                  {t.notifications.discountAmountLabel}
                </span>
                <span dir="ltr" className="font-mono-tabular font-semibold text-[#1F6A41] dark:text-[#8BE0B0]">
                  {formatSypAmount(details.discountAmount, lang)}
                </span>
              </div>
            )}

            {details.finalAmount !== null && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="font-semibold text-[#1A1328] dark:text-[#F4EFFB]">
                  {t.notifications.finalAmountLabel}
                </span>
                <span dir="ltr" className="font-mono-tabular text-sm font-extrabold text-[#3D1F69] dark:text-[#E4C981]">
                  {formatSypAmount(details.finalAmount, lang)}
                </span>
              </div>
            )}

            {details.pointsAwarded !== null && details.pointsAwarded > 0 && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[#6D6282] dark:text-[#ACA0C3]">
                  {t.notifications.pointsEarnedLabel}
                </span>
                <span dir="ltr" className="font-mono-tabular font-bold text-[#1F6A41] dark:text-[#8BE0B0]">
                  +{details.pointsAwarded}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
