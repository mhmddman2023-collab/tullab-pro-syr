import type { Language } from '../types';

// Represents an already-localized, secret-free error message safe to display directly to users.
export class ApiError extends Error {
  status?: number;
  isUserSafe = true;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Translates raw auth/network/database errors into polite, non-technical user messages.
// Never exposes internal vendor names (Supabase/Resend/SMTP) or error codes to the UI.
export function toUserFriendlyError(err: unknown, lang: Language = 'ar'): string {
  if (err instanceof ApiError && err.message.trim()) {
    return err.message.trim();
  }

  const raw =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : '';

  const lower = raw.toLowerCase();
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name ?? '')
      : '';
  const status =
    err && typeof err === 'object' && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined;

  if (import.meta.env.DEV && raw) {
    console.debug('[internal-error]', raw, status ?? '');
  }

  if (name === 'AbortError' || lower.includes('timeout') || lower.includes('aborted')) {
    return lang === 'ar'
      ? 'استغرق الطلب وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى أو تقليل حجم الملف/النص.'
      : 'The request took too long to complete. Please try again or shorten the material.';
  }

  if (status === 413 || lower.includes('entity too large') || lower.includes('payload too large')) {
    return lang === 'ar'
      ? 'حجم الملف المرفق كبير جداً. الحد الأقصى لملف PDF هو 11 ميغابايت.'
      : 'The uploaded file is too large. Maximum PDF size is 11 MB.';
  }

  if (status === 429 || lower.includes('rate limit') || lower.includes('too many') || lower.includes('429')) {
    return lang === 'ar'
      ? 'تعذر تنفيذ الطلب حالياً بسبب كثرة المحاولات. يرجى الانتظار قليلاً ثم المحاولة مجدداً.'
      : 'Unable to process the request right now due to too many attempts. Please wait a moment and try again.';
  }

  if (
    lower.includes('already registered') ||
    lower.includes('user already exists') ||
    lower.includes('already been registered')
  ) {
    return lang === 'ar'
      ? 'هذا البريد مسجل مسبقاً، يمكنك تسجيل الدخول أو استعادة كلمة المرور.'
      : 'This email is already registered. You can sign in or reset your password.';
  }

  if (lower.includes('invalid login') || lower.includes('invalid credentials')) {
    return lang === 'ar'
      ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
      : 'Incorrect email or password.';
  }

  if (lower.includes('email not confirmed')) {
    return lang === 'ar'
      ? 'يرجى مراجعة بريدك الإلكتروني لتفعيل الحساب قبل تسجيل الدخول.'
      : 'Please check your email and confirm your account before signing in.';
  }

  if (lower.includes('weak password') || (lower.includes('password') && lower.includes('characters'))) {
    return lang === 'ar'
      ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.'
      : 'Password must be at least 8 characters long.';
  }

  if (lower.includes('email') && (lower.includes('invalid') || lower.includes('valid'))) {
    return lang === 'ar'
      ? 'يرجى إدخال بريد إلكتروني صحيح.'
      : 'Please enter a valid email address.';
  }

  if (lower.includes('smtp') || lower.includes('error sending confirmation email') || lower.includes('error sending recovery email')) {
    return lang === 'ar'
      ? 'تعذر إرسال رسالة التفعيل حالياً. يرجى المحاولة لاحقاً.'
      : 'Unable to send the email right now. Please try again later.';
  }

  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return lang === 'ar'
      ? 'تعذر الاتصال بالخدمة حالياً. يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.'
      : 'Unable to reach the service right now. Please check your connection and try again.';
  }

  if (lower.includes('forbidden')) {
    return lang === 'ar'
      ? 'ليس لديك صلاحية لتنفيذ هذا الإجراء.'
      : 'You do not have permission to perform this action.';
  }

  return lang === 'ar'
    ? 'حدث خطأ أثناء تنفيذ الطلب. يرجى المحاولة لاحقاً.'
    : 'Something went wrong while processing your request. Please try again later.';
}

export function isValidSafeUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
