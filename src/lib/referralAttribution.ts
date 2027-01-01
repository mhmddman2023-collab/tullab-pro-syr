const PENDING_REFERRAL_STORAGE_KEY = 'tp-pending-referral';

// Matches standard TP-XXXXXX referral codes (allowing 4-12 uppercase alphanumeric chars for future safety)
export const REFERRAL_CODE_REGEX = /^TP-[A-Z0-9]{4,12}$/;

// Matches permanent TULLAB PRO Student ID: TPR- followed by 12 uppercase hex chars
export const TULLAB_PRO_ID_REGEX = /^TPR-[0-9A-F]{12}$/;

export function normalizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  return REFERRAL_CODE_REGEX.test(cleaned) ? cleaned : null;
}

export function isValidTullabProId(raw: unknown): raw is string {
  return typeof raw === 'string' && TULLAB_PRO_ID_REGEX.test(raw.trim().toUpperCase());
}

/**
 * Extracts a valid `?ref=TP-XXXXXX` attribution parameter from the URL,
 * persists it until the referred student completes registration and their
 * first verified sign-in, and cleans `?ref` from the URL bar without
 * disturbing any other query/hash parameters (such as auth callbacks).
 */
export function captureReferralFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const rawRef = url.searchParams.get('ref');
    if (!rawRef) return null;

    const normalized = normalizeReferralCode(rawRef);
    if (normalized) {
      window.localStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, normalized);
    }

    url.searchParams.delete('ref');
    const nextSearch = url.searchParams.toString();
    const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    window.history.replaceState({}, document.title, nextUrl);

    return normalized;
  } catch {
    return null;
  }
}

export function getPendingReferralCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeReferralCode(window.localStorage.getItem(PENDING_REFERRAL_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearPendingReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function buildReferralShareUrl(referralCode: string): string {
  const normalized = normalizeReferralCode(referralCode);
  if (!normalized || typeof window === 'undefined') return '';
  const url = new URL('/', window.location.origin);
  url.searchParams.set('ref', normalized);
  return url.toString();
}
