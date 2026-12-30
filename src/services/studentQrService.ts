import { supabase } from '../lib/supabase';
import { ApiError, toUserFriendlyError } from '../lib/errors';
import type { Language } from '../types';

export const STUDENT_QR_EDGE_FUNCTION = 'student-qr-token';
export const STUDENT_QR_TOKEN_REGEX = /^TPQR_[A-Za-z0-9_-]{43}$/;

export interface StudentQrTokenPayload {
  qrToken: string;
  createdAt: string;
  expiresAt: string | null;
}

export interface StudentQrRevokeResult {
  revoked: boolean;
  revokedCount: number;
}

/**
 * Strictly verifies that a token string matches the cryptographic QR format
 * expected by `verify_student_qr_token` (`TPQR_` + 43 base64url chars).
 * Rejects referral codes (`TP-...`), UUIDs, emails, and malformed strings.
 */
export function isValidStudentQrToken(value: unknown): value is string {
  return typeof value === 'string' && STUDENT_QR_TOKEN_REGEX.test(value.trim());
}

function unavailableMessage(lang: Language): string {
  return lang === 'ar'
    ? 'خدمة رمز QR غير متاحة حالياً. يرجى المحاولة لاحقاً.'
    : 'Your QR code is temporarily unavailable. Please try again later.';
}

async function invokeQrFunction<T>(
  action: 'issue' | 'regenerate' | 'revoke',
  lang: Language
): Promise<T> {
  if (!supabase) {
    throw new ApiError(unavailableMessage(lang), 503);
  }

  const { data, error } = await supabase.functions.invoke(STUDENT_QR_EDGE_FUNCTION, {
    body: { action },
  });

  if (error) {
    const status =
      typeof error === 'object' && error !== null && 'context' in error
        ? (error as { context?: { status?: number } }).context?.status
        : undefined;

    if (status === 401) {
      throw new ApiError(
        lang === 'ar'
          ? 'يرجى تسجيل الدخول مجدداً لعرض رمز QR الخاص بك.'
          : 'Please sign in again to view your QR code.',
        401
      );
    }

    if (status === 403) {
      throw new ApiError(
        lang === 'ar'
          ? 'يرجى تأكيد بريدك الإلكتروني أولاً لاستخدام رمز QR.'
          : 'Please verify your email address first to use your QR code.',
        403
      );
    }

    throw new ApiError(unavailableMessage(lang), status ?? 503);
  }

  if (!data || typeof data !== 'object' || (data as { ok?: unknown }).ok !== true) {
    const code =
      data && typeof data === 'object' && 'error' in data
        ? String((data as { error?: unknown }).error ?? '')
        : '';

    if (code === 'email_not_verified') {
      throw new ApiError(
        lang === 'ar'
          ? 'يرجى تأكيد بريدك الإلكتروني أولاً لاستخدام رمز QR.'
          : 'Please verify your email address first to use your QR code.',
        403
      );
    }

    if (code === 'unauthorized') {
      throw new ApiError(
        lang === 'ar'
          ? 'يرجى تسجيل الدخول مجدداً لعرض رمز QR الخاص بك.'
          : 'Please sign in again to view your QR code.',
        401
      );
    }

    throw new ApiError(unavailableMessage(lang), 503);
  }

  return data as T;
}

export async function requestStudentQrToken(
  action: 'issue' | 'regenerate',
  lang: Language = 'ar'
): Promise<StudentQrTokenPayload> {
  try {
    const res = await invokeQrFunction<{
      ok: true;
      qr_token?: unknown;
      created_at?: unknown;
      expires_at?: unknown;
    }>(action, lang);

    if (!isValidStudentQrToken(res.qr_token)) {
      throw new ApiError(unavailableMessage(lang), 502);
    }

    return {
      qrToken: res.qr_token.trim(),
      createdAt:
        typeof res.created_at === 'string' && res.created_at.trim()
          ? res.created_at
          : new Date().toISOString(),
      expiresAt:
        typeof res.expires_at === 'string' && res.expires_at.trim()
          ? res.expires_at
          : null,
    };
  } catch (err) {
    throw err instanceof ApiError ? err : new ApiError(toUserFriendlyError(err, lang));
  }
}

export async function revokeStudentQrToken(
  lang: Language = 'ar'
): Promise<StudentQrRevokeResult> {
  try {
    const res = await invokeQrFunction<{
      ok: true;
      revoked?: unknown;
      revoked_count?: unknown;
    }>('revoke', lang);

    return {
      revoked: Boolean(res.revoked),
      revokedCount:
        typeof res.revoked_count === 'number' && Number.isFinite(res.revoked_count)
          ? res.revoked_count
          : 0,
    };
  } catch (err) {
    throw err instanceof ApiError ? err : new ApiError(toUserFriendlyError(err, lang));
  }
}
