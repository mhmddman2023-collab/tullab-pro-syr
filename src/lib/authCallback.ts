import { supabase } from './supabase';
import type { EmailOtpType, Session } from '@supabase/supabase-js';

export type AuthCallbackKind =
  | 'none'
  | 'signup'
  | 'recovery'
  | 'email_change'
  | 'error'
  | 'invalid';

export interface CapturedAuthCallback {
  hasCallback: boolean;
  isCallbackPath: boolean;
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  accessToken: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

export type AuthCallbackResolutionStatus =
  | 'verified'
  | 'verified_no_session'
  | 'recovery_ready'
  | 'expired'
  | 'already_used'
  | 'invalid'
  | 'missing_params'
  | 'network_error';

export interface AuthCallbackResolution {
  status: AuthCallbackResolutionStatus;
  session: Session | null;
  email: string | null;
  errorDetail?: string;
}

const VALID_OTP_TYPES = new Set<string>([
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
]);

function isAuthCallbackPathname(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  return clean === '/auth/callback' || clean === '/confirm' || clean === '/verify';
}

// Synchronously capture URL query/hash params at module boot BEFORE Supabase's
// `detectSessionInUrl: true` parses and strips them from window.location.
function captureInitialCallback(): CapturedAuthCallback {
  if (typeof window === 'undefined') {
    return {
      hasCallback: false,
      isCallbackPath: false,
      code: null,
      tokenHash: null,
      type: null,
      accessToken: null,
      error: null,
      errorCode: null,
      errorDescription: null,
    };
  }

  const search = new URLSearchParams(window.location.search || '');
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hash = new URLSearchParams(rawHash || '');

  const getParam = (key: string): string | null => {
    const val = search.get(key) ?? hash.get(key);
    return val && val.trim() ? val.trim() : null;
  };

  const code = getParam('code');
  const tokenHash = getParam('token_hash');
  const type = getParam('type');
  const accessToken = hash.get('access_token')?.trim() || null;
  const error = getParam('error');
  const errorCode = getParam('error_code');
  const errorDescription = getParam('error_description');
  const isCallbackPath = isAuthCallbackPathname(window.location.pathname || '/');

  const hasAuthParam = Boolean(
    code || tokenHash || accessToken || error || errorCode || errorDescription
  );

  return {
    hasCallback: hasAuthParam || isCallbackPath,
    isCallbackPath,
    code,
    tokenHash,
    type,
    accessToken,
    error,
    errorCode,
    errorDescription,
  };
}

const initialCallback: CapturedAuthCallback = captureInitialCallback();
let resolutionPromise: Promise<AuthCallbackResolution> | null = null;

export function hasInitialAuthCallback(): boolean {
  return initialCallback.hasCallback;
}

export function getInitialAuthCallback(): CapturedAuthCallback {
  return initialCallback;
}

// Single source of truth for Supabase redirect URLs across signUp, resend, and resetPassword.
// Using the actual window origin ensures web/mobile browser deployments return to the live app
// instead of a stale or unreachable localhost URL when allowlisted in Supabase Dashboard.
export function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/`;
}

// Strip sensitive tokens, codes, and callback params from the address bar after capture/processing.
export function clearAuthCallbackUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const target = '/';
    if (window.location.pathname !== target || window.location.search || window.location.hash) {
      window.history.replaceState({}, document.title, target);
    }
  } catch {
    // Ignore history API errors in restricted webviews
  }
}

function classifyErrorMessage(
  errorCode: string | null,
  rawMessage: string
): AuthCallbackResolutionStatus {
  const code = (errorCode || '').toLowerCase();
  const msg = rawMessage.toLowerCase();

  if (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('timeout')
  ) {
    return 'network_error';
  }
  if (
    code === 'otp_expired' ||
    msg.includes('expired') ||
    msg.includes('has expired')
  ) {
    return 'expired';
  }
  if (
    msg.includes('already confirmed') ||
    msg.includes('already been confirmed') ||
    msg.includes('already used') ||
    msg.includes('already verified')
  ) {
    return 'already_used';
  }
  return 'invalid';
}

function waitForSessionSettlement(timeoutMs = 1800): Promise<Session | null> {
  const client = supabase;
  if (!client) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = (s: Session | null) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      sub?.subscription.unsubscribe();
      resolve(s);
    };

    const { data: sub } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (nextSession) finish(nextSession);
    });

    const timer = window.setTimeout(() => {
      client.auth
        .getSession()
        .then(({ data }) => finish(data.session ?? null))
        .catch(() => finish(null));
    }, timeoutMs);

    client.auth
      .getSession()
      .then(({ data }) => {
        if (data.session) finish(data.session);
      })
      .catch(() => {
        // Let timeout resolve cleanly
      });
  });
}

// Memoized singleton resolver so React StrictMode double-mounts NEVER consume a single-use
// PKCE code or OTP token_hash twice.
export function resolveAuthCallback(): Promise<AuthCallbackResolution> {
  if (resolutionPromise) return resolutionPromise;

  resolutionPromise = (async (): Promise<AuthCallbackResolution> => {
    const cb = initialCallback;

    if (!supabase) {
      clearAuthCallbackUrl();
      return { status: 'network_error', session: null, email: null };
    }

    // 1. Explicit error returned from Supabase Auth (expired, access_denied, invalid link, etc.)
    if (cb.error || cb.errorCode || cb.errorDescription) {
      const desc = cb.errorDescription || cb.error || '';
      const status = classifyErrorMessage(cb.errorCode, desc);
      clearAuthCallbackUrl();
      return { status, session: null, email: null, errorDetail: desc || undefined };
    }

    // 2. Custom email template token_hash + type (works cross-device & across browsers without PKCE verifier)
    if (cb.tokenHash) {
      const normalizedType = cb.type && VALID_OTP_TYPES.has(cb.type) ? cb.type : 'signup';
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          token_hash: cb.tokenHash,
          type: normalizedType as EmailOtpType,
        });
        clearAuthCallbackUrl();
        if (error) {
          const status = classifyErrorMessage(
            (error as { code?: string }).code || null,
            error.message || ''
          );
          return { status, session: null, email: null };
        }
        const session = data.session ?? null;
        if (normalizedType === 'recovery') {
          return {
            status: session ? 'recovery_ready' : 'verified_no_session',
            session,
            email: data.user?.email ?? session?.user?.email ?? null,
          };
        }
        return {
          status: session ? 'verified' : 'verified_no_session',
          session,
          email: data.user?.email ?? session?.user?.email ?? null,
        };
      } catch (err) {
        clearAuthCallbackUrl();
        const msg = err instanceof Error ? err.message : '';
        return { status: classifyErrorMessage(null, msg), session: null, email: null };
      }
    }

    // 3. PKCE authorization code flow (?code=...)
    if (cb.code) {
      try {
        // First wait briefly in case Supabase's detectSessionInUrl already exchanged the single-use code.
        const settled = await waitForSessionSettlement(1200);
        if (settled) {
          clearAuthCallbackUrl();
          return {
            status: cb.type === 'recovery' ? 'recovery_ready' : 'verified',
            session: settled,
            email: settled.user?.email ?? null,
          };
        }

        // Not exchanged automatically (e.g., implicit-mode client receiving a PKCE code link)
        const { data, error } = await supabase.auth.exchangeCodeForSession(cb.code);
        clearAuthCallbackUrl();
        if (error) {
          const status = classifyErrorMessage(
            (error as { code?: string }).code || null,
            error.message || ''
          );
          return { status, session: null, email: null };
        }
        const session = data.session ?? null;
        return {
          status:
            cb.type === 'recovery'
              ? session
                ? 'recovery_ready'
                : 'verified_no_session'
              : session
                ? 'verified'
                : 'verified_no_session',
          session,
          email: data.user?.email ?? session?.user?.email ?? null,
        };
      } catch (err) {
        clearAuthCallbackUrl();
        const msg = err instanceof Error ? err.message : '';
        return { status: classifyErrorMessage(null, msg), session: null, email: null };
      }
    }

    // 4. Implicit hash token flow (#access_token=...&type=signup)
    if (cb.accessToken) {
      try {
        const settled = await waitForSessionSettlement(2500);
        clearAuthCallbackUrl();
        if (settled) {
          return {
            status: cb.type === 'recovery' ? 'recovery_ready' : 'verified',
            session: settled,
            email: settled.user?.email ?? null,
          };
        }
        return { status: 'invalid', session: null, email: null };
      } catch {
        clearAuthCallbackUrl();
        return { status: 'network_error', session: null, email: null };
      }
    }

    // 5. Landed directly on /auth/callback without any callback parameters
    if (cb.isCallbackPath) {
      const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      clearAuthCallbackUrl();
      if (data.session?.user?.email_confirmed_at) {
        return {
          status: 'verified',
          session: data.session,
          email: data.session.user.email ?? null,
        };
      }
      return { status: 'missing_params', session: null, email: null };
    }

    clearAuthCallbackUrl();
    return { status: 'missing_params', session: null, email: null };
  })();

  return resolutionPromise;
}
