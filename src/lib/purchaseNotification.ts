import type { Language, NotificationRecord } from '../types';

export const PURCHASE_NOTIFICATION_CURRENCY = 'SYP';
export const PURCHASE_DISPLAY_TIMEZONE = 'Asia/Damascus';

export interface PurchaseNotificationDetails {
  merchantName: string;
  invoiceReference: string;
  originalAmount: number | null;
  discountAmount: number | null;
  finalAmount: number | null;
  purchasedAt: string | null;
  pointsAwarded: number | null;
}

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function toCleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function formatSypAmount(amount: number, _lang?: Language): string {
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(amount);
  return `${formatted} ${PURCHASE_NOTIFICATION_CURRENCY}`;
}

export function formatPurchaseTimestamp(
  isoTimestamp: string | null | undefined,
  lang: Language
): string {
  if (!isoTimestamp) return '';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return '';

  const locale = lang === 'ar' ? 'ar-SY' : 'en-US';
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: PURCHASE_DISPLAY_TIMEZONE,
    }).format(parsed);
  } catch {
    return parsed.toLocaleString(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }
}

export function extractPurchaseNotificationDetails(
  notification: NotificationRecord | null | undefined
): PurchaseNotificationDetails | null {
  if (!notification || notification.notification_type !== 'purchase') return null;

  const meta =
    notification.metadata && typeof notification.metadata === 'object'
      ? notification.metadata
      : notification.data && typeof notification.data === 'object'
        ? notification.data
        : null;

  if (!meta) return null;

  const merchantName = toCleanString(meta.merchant_name);
  const invoiceReference = toCleanString(meta.invoice_reference);
  if (!merchantName || !invoiceReference) return null;

  return {
    merchantName,
    invoiceReference,
    originalAmount: toFiniteNumber(meta.original_amount),
    discountAmount: toFiniteNumber(meta.discount_amount),
    finalAmount: toFiniteNumber(meta.final_amount),
    purchasedAt: toCleanString(meta.purchased_at) || notification.created_at || null,
    pointsAwarded: toFiniteNumber(meta.points_awarded),
  };
}
