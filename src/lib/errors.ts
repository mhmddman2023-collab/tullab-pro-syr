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
  const rawCode =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '').toLowerCase()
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

  if (
    rawCode === 'otp_expired' ||
    lower.includes('token has expired') ||
    lower.includes('otp has expired') ||
    lower.includes('code has expired') ||
    lower.includes('otp_expired')
  ) {
    return lang === 'ar'
      ? 'انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد والمحاولة مرة أخرى.'
      : 'The verification code has expired. Please request a new code and try again.';
  }

  if (
    rawCode === 'invalid_otp' ||
    lower.includes('token is invalid') ||
    lower.includes('invalid token') ||
    lower.includes('invalid otp') ||
    lower.includes('otp_disabled') ||
    lower.includes('token not found') ||
    lower.includes('invalid verification code')
  ) {
    return lang === 'ar'
      ? 'رمز التحقق غير صحيح أو منتهي الصلاحية. يرجى التأكد من الرمز والمحاولة مرة أخرى.'
      : 'The verification code is invalid or expired. Please check the code and try again.';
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

  if (lower.includes('empty_refresh_result') || lower.includes('empty_null_response')) {
    return lang === 'ar'
      ? 'عاد التحديث بنتيجة غير متوقعة؛ تم الاحتفاظ بالبيانات المعروضة حالياً. يمكنك إعادة المحاولة.'
      : 'Refresh returned an unexpected empty result; keeping currently displayed data. You can retry.';
  }

  if (
    lower.includes('category_enum_missing') ||
    lower.includes('invalid input value for enum')
  ) {
    return lang === 'ar'
      ? 'هذا القسم غير متاح حالياً. يرجى المحاولة لاحقاً.'
      : 'This section is currently unavailable. Please try again later.';
  }

  if (lower.includes('permission denied') || lower.includes('row-level security')) {
    return lang === 'ar'
      ? 'تعذر قراءة بيانات هذا القسم حالياً بسبب صلاحيات العرض.'
      : 'Unable to read listings for this category due to visibility permissions.';
  }

  return lang === 'ar'
    ? 'حدث خطأ أثناء تنفيذ الطلب. يرجى المحاولة لاحقاً.'
    : 'Something went wrong while processing your request. Please try again later.';
}

export function maskEmailAddress(email: string): string {
  const cleaned = email.trim();
  const atIndex = cleaned.indexOf('@');
  if (atIndex <= 0 || atIndex === cleaned.length - 1) return '';
  const local = cleaned.slice(0, atIndex);
  const domain = cleaned.slice(atIndex + 1);
  if (!domain.includes('.')) return '';
  const visibleCount = local.length <= 2 ? 1 : 2;
  const visiblePrefix = local.slice(0, visibleCount);
  return `${visiblePrefix}***@${domain}`;
}

export function stripInvisibleUrlChars(value: string): string {
  // Remove Unicode zero-width and bidi control characters commonly pasted from Arabic apps/browsers
  return value.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').trim();
}

export function isValidSafeUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = stripInvisibleUrlChars(url);
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Resolves a safe external website URL from a Supabase business or university row.
 * Reads ONLY website-specific fields (never unrelated fields like `maps_url`).
 * Supports protocol-less valid domains (e.g. `www.example.com`) and blocks unsafe schemes.
 */
export function resolveBusinessWebsiteUrl(record: unknown): string | null {
  if (!record || typeof record !== 'object') return null;
  const row = record as Record<string, unknown>;

  const websiteCandidates = [
    row.website_url,
    row.websiteUrl,
    row.web_url,
    row.site_url,
    row.website,
  ];

  for (const candidate of websiteCandidates) {
    if (typeof candidate !== 'string') continue;
    let trimmed = stripInvisibleUrlChars(candidate);
    if (!trimmed) continue;

    // Reject strings containing internal whitespace (malformed text / addresses)
    if (/\s/.test(trimmed)) continue;

    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
    if (!hasScheme) {
      // Only prepend https:// when value looks like a real domain (contains a dot and valid TLD)
      if (!/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\.(?:[a-z]{2,})(?:[/?#:].*)?$/i.test(trimmed) &&
          !/^[a-z0-9-]+(?:\.[a-z]{2,})(?:[/?#:].*)?$/i.test(trimmed)) {
        continue;
      }
      trimmed = `https://${trimmed}`;
    }

    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname.includes('.')
      ) {
        return parsed.toString();
      }
    } catch {
      // Ignore malformed candidate and try next field
    }
  }

  return null;
}

/**
 * Resolves a safe external Google Maps URL from a Supabase business listing row.
 * Reads ONLY map-specific fields (never `website_url`) and falls back strictly
 * to valid, finite latitude/longitude coordinates. Never invents coordinates or links.
 */
export function resolveBusinessMapsUrl(record: unknown): string | null {
  if (!record || typeof record !== 'object') return null;
  const row = record as Record<string, unknown>;

  const mapFieldCandidates = [
    row.maps_url,
    row.google_maps_url,
    row.google_map_url,
    row.map_url,
    row.location_url,
    row.maps_link,
    row.google_maps_link,
    row.location_link,
    row.geo_url,
    row.mapsUrl,
    row.googleMapsUrl,
  ];

  const coordsFromString = (value: string): string | null => {
    const match = value.match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (!match) return null;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
    }
    return null;
  };

  for (const candidate of mapFieldCandidates) {
    if (typeof candidate !== 'string') continue;
    let trimmed = stripInvisibleUrlChars(candidate);
    if (!trimmed) continue;

    // Support direct "lat, lng" coordinate strings pasted into a maps URL field
    const directCoords = coordsFromString(trimmed);
    if (directCoords) return directCoords;

    // Safely extract src URL from a pasted Google Maps iframe snippet (never renders HTML)
    if (/^<iframe\b/i.test(trimmed)) {
      const srcMatch = trimmed.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
      if (srcMatch?.[1]) {
        trimmed = stripInvisibleUrlChars(srcMatch[1]);
      } else {
        continue;
      }
    }

    // Normalize bare Google Maps hostnames missing protocol (e.g. "maps.app.goo.gl/abc", "share.google/xyz")
    if (
      !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) &&
      /^(www\.)?(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps|share\.google|maps\.google\.[a-z.]+|google\.[a-z.]+\/maps)(\/|$|\?)/i.test(
        trimmed
      )
    ) {
      trimmed = `https://${trimmed}`;
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Ignore malformed candidate and continue to next field / coordinate fallback
    }
  }

  const coordPairs: Array<[unknown, unknown]> = [
    [row.latitude, row.longitude],
    [row.lat, row.lng],
    [row.geo_lat, row.geo_lng],
    [row.location_lat, row.location_lng],
  ];

  for (const [rawLat, rawLng] of coordPairs) {
    if (
      rawLat === null ||
      rawLat === undefined ||
      rawLat === '' ||
      rawLng === null ||
      rawLng === undefined ||
      rawLng === ''
    ) {
      continue;
    }
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
    }
  }

  return null;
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

