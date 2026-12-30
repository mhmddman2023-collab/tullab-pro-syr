export type BiometricPlatform = 'ios' | 'android' | 'desktop' | 'unsupported';

export interface BiometricCapabilities {
  available: boolean;
  platform: BiometricPlatform;
  /** True when the browser runs inside a cross-origin iframe where WebAuthn may be blocked by permissions policy. */
  inIframe: boolean;
  reason: 'ready' | 'unsupported_browser' | 'no_enrolled_biometric' | 'blocked_context';
}

export interface StoredBiometricCredential {
  credentialId: string; // Base64URL
  /** Optional SPKI public key (Base64URL) when browser supports getPublicKey(). */
  publicKeySpki: string | null;
  /** COSE algorithm identifier (e.g. -7 for ES256, -257 for RS256). */
  algorithm: number;
  registeredAt: string;
  requiresReverify: boolean;
}

export interface StoredAppLockRecord {
  version: 1;
  userId: string;
  passcodeHash: string; // Base64 PBKDF2-HMAC-SHA256 output
  passcodeSalt: string; // Base64 16-byte random salt
  passcodeIterations: number;
  passcodeLength: number;
  failedAttempts: number;
  lockedUntil: number | null;
  biometric: StoredBiometricCredential | null;
  setupCompletedAt: string;
  updatedAt: string;
}

export const PASSCODE_LENGTH = 6;
const PBKDF2_ITERATIONS = 120_000;
const LOCK_KEY_PREFIX = 'tp-applock-v1:';
const MAX_ATTEMPTS_BEFORE_LOCKOUT = 5;

function getStorageKey(userId: string): string {
  return `${LOCK_KEY_PREFIX}${userId}`;
}

export function detectBiometricPlatform(): BiometricPlatform {
  if (typeof navigator === 'undefined') return 'unsupported';
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  // iPadOS reports MacIntel with touch points
  const isIPadOS = platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isIPadOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return 'desktop';
  return 'unsupported';
}

export async function detectBiometricCapabilities(): Promise<BiometricCapabilities> {
  const platform = detectBiometricPlatform();
  const inIframe = (() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    typeof window.PublicKeyCredential === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.credentials
  ) {
    return { available: false, platform, inIframe, reason: 'unsupported_browser' };
  }

  try {
    const supported =
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!supported) {
      return { available: false, platform, inIframe, reason: 'no_enrolled_biometric' };
    }
    return { available: true, platform, inIframe, reason: 'ready' };
  } catch {
    return { available: false, platform, inIframe, reason: 'blocked_context' };
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return base64ToBytes(padded + '='.repeat(padLen));
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function validateNewPasscode(passcode: string): { valid: boolean; reason?: 'format' | 'weak' } {
  if (!/^\d{6}$/.test(passcode)) {
    return { valid: false, reason: 'format' };
  }
  // Block trivial all-identical digits (e.g. 000000, 111111) and strict ascending/descending runs (123456, 654321)
  if (/^(\d)\1{5}$/.test(passcode)) {
    return { valid: false, reason: 'weak' };
  }
  const digits = passcode.split('').map(Number);
  const isAscending = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
  const isDescending = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
  if (isAscending || isDescending) {
    return { valid: false, reason: 'weak' };
  }
  return { valid: true };
}

export async function hashPasscode(
  passcode: string,
  existingSalt?: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<{ hash: string; salt: string; iterations: number }> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('CRYPTO_UNAVAILABLE');
  }
  const salt = existingSalt ?? globalThis.crypto.getRandomValues(new Uint8Array(16));
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBuffer(salt),
      iterations,
    },
    baseKey,
    256
  );
  return {
    hash: bytesToBase64(new Uint8Array(derivedBits)),
    salt: bytesToBase64(salt),
    iterations,
  };
}

export async function verifyPasscodeAgainstRecord(
  passcode: string,
  record: Pick<StoredAppLockRecord, 'passcodeHash' | 'passcodeSalt' | 'passcodeIterations'>
): Promise<boolean> {
  if (!/^\d+$/.test(passcode)) return false;
  try {
    const saltBytes = base64ToBytes(record.passcodeSalt);
    const derived = await hashPasscode(passcode, saltBytes, record.passcodeIterations);
    return timingSafeEqualBytes(base64ToBytes(derived.hash), base64ToBytes(record.passcodeHash));
  } catch {
    return false;
  }
}

export function loadAppLockRecord(userId: string): StoredAppLockRecord | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAppLockRecord>;
    if (
      parsed.version !== 1 ||
      parsed.userId !== userId ||
      typeof parsed.passcodeHash !== 'string' ||
      typeof parsed.passcodeSalt !== 'string' ||
      typeof parsed.passcodeIterations !== 'number'
    ) {
      return null;
    }
    return {
      version: 1,
      userId,
      passcodeHash: parsed.passcodeHash,
      passcodeSalt: parsed.passcodeSalt,
      passcodeIterations: parsed.passcodeIterations,
      passcodeLength: typeof parsed.passcodeLength === 'number' ? parsed.passcodeLength : PASSCODE_LENGTH,
      failedAttempts: typeof parsed.failedAttempts === 'number' ? Math.max(0, parsed.failedAttempts) : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : null,
      biometric: parsed.biometric ?? null,
      setupCompletedAt: typeof parsed.setupCompletedAt === 'string' ? parsed.setupCompletedAt : new Date().toISOString(),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveAppLockRecord(record: StoredAppLockRecord): void {
  if (typeof window === 'undefined' || !record.userId) return;
  try {
    const updated: StoredAppLockRecord = {
      ...record,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(getStorageKey(record.userId), JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getLockoutDurationMs(failedAttempts: number): number {
  if (failedAttempts < MAX_ATTEMPTS_BEFORE_LOCKOUT) return 0;
  if (failedAttempts === 5) return 30_000; // 30s
  if (failedAttempts === 6) return 60_000; // 1m
  if (failedAttempts === 7) return 5 * 60_000; // 5m
  return 15 * 60_000; // 15m
}

export function getRemainingLockoutMs(record: StoredAppLockRecord | null, now = Date.now()): number {
  if (!record?.lockedUntil) return 0;
  return Math.max(0, record.lockedUntil - now);
}

export function recordFailedPasscodeAttempt(record: StoredAppLockRecord, now = Date.now()): {
  nextRecord: StoredAppLockRecord;
  lockoutMs: number;
  attemptsRemaining: number;
} {
  const failedAttempts = record.failedAttempts + 1;
  const lockoutMs = getLockoutDurationMs(failedAttempts);
  const nextRecord: StoredAppLockRecord = {
    ...record,
    failedAttempts,
    lockedUntil: lockoutMs > 0 ? now + lockoutMs : null,
    updatedAt: new Date(now).toISOString(),
  };
  saveAppLockRecord(nextRecord);
  const attemptsRemaining = Math.max(0, MAX_ATTEMPTS_BEFORE_LOCKOUT - failedAttempts);
  return { nextRecord, lockoutMs, attemptsRemaining };
}

export function clearPasscodeFailures(record: StoredAppLockRecord): StoredAppLockRecord {
  const nextRecord: StoredAppLockRecord = {
    ...record,
    failedAttempts: 0,
    lockedUntil: null,
    updatedAt: new Date().toISOString(),
  };
  saveAppLockRecord(nextRecord);
  return nextRecord;
}

export type BiometricActionResult =
  | { ok: true; credential?: StoredBiometricCredential }
  | {
      ok: false;
      code:
        | 'unsupported'
        | 'cancelled'
        | 'enrollment_changed'
        | 'verification_failed'
        | 'blocked_iframe'
        | 'unknown';
    };

function getWebAuthnRpId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window.location.hostname;
  if (!host) return undefined;
  return host;
}

/**
 * Registers a real platform-bound WebAuthn biometric credential (Android BiometricPrompt /
 * iOS Face ID or Touch ID via LocalAuthentication / Desktop platform authenticator).
 * Never collects or stores biometric images or templates.
 */
export async function registerBiometricCredential(params: {
  userId: string;
  email: string;
  displayName: string;
}): Promise<BiometricActionResult> {
  const caps = await detectBiometricCapabilities();
  if (!caps.available) {
    return { ok: false, code: 'unsupported' };
  }

  try {
    const challenge = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const userBytes = new TextEncoder().encode(params.userId.slice(0, 64));
    const rpId = getWebAuthnRpId();

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        rp: {
          name: 'TULLAB PRO',
          ...(rpId ? { id: rpId } : {}),
        },
        user: {
          id: toArrayBuffer(userBytes),
          name: params.email || params.userId,
          displayName: params.displayName || params.email || 'TULLAB PRO Student',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 }, // ES256 (preferred on iOS Secure Enclave & Android Keystore)
          { type: 'public-key', alg: -257 }, // RS256 fallback
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { ok: false, code: 'cancelled' };
    }

    const response = credential.response as AuthenticatorAttestationResponse;
    let publicKeySpki: string | null = null;
    let algorithm = -7;

    if (typeof response.getPublicKey === 'function') {
      const pk = response.getPublicKey();
      if (pk) {
        publicKeySpki = bytesToBase64Url(new Uint8Array(pk));
      }
    }
    if (typeof response.getPublicKeyAlgorithm === 'function') {
      const alg = response.getPublicKeyAlgorithm();
      if (typeof alg === 'number') algorithm = alg;
    }

    return {
      ok: true,
      credential: {
        credentialId: bytesToBase64Url(new Uint8Array(credential.rawId)),
        publicKeySpki,
        algorithm,
        registeredAt: new Date().toISOString(),
        requiresReverify: false,
      },
    };
  } catch (err) {
    const domErr = err as { name?: string; message?: string };
    const name = domErr?.name || '';
    const msg = (domErr?.message || '').toLowerCase();
    if (name === 'SecurityError' || msg.includes('permissions policy') || msg.includes('publickey-credentials')) {
      return { ok: false, code: 'blocked_iframe' };
    }
    if (name === 'NotAllowedError' || name === 'AbortError') {
      return { ok: false, code: caps.inIframe ? 'blocked_iframe' : 'cancelled' };
    }
    return { ok: false, code: 'unknown' };
  }
}

function derToRawEcdsaSignature(der: Uint8Array, size = 64): Uint8Array | null {
  // WebAuthn returns ASN.1 DER ECDSA signatures; Web Crypto expects raw r||s (64 bytes for P-256).
  if (der.length === size) return der;
  if (der.length < 8 || der[0] !== 0x30) return null;
  let offset = 2;
  if (der[1] & 0x80) {
    offset = 2 + (der[1] & 0x7f);
  }
  if (der[offset] !== 0x02) return null;
  const rLen = der[offset + 1];
  const rStart = offset + 2;
  let r = der.slice(rStart, rStart + rLen);
  offset = rStart + rLen;
  if (der[offset] !== 0x02) return null;
  const sLen = der[offset + 1];
  const sStart = offset + 2;
  let s = der.slice(sStart, sStart + sLen);

  // Strip leading sign byte 0x00 if present and left-pad to component length
  const half = size / 2;
  if (r.length > half && r[0] === 0x00) r = r.slice(1);
  if (s.length > half && s[0] === 0x00) s = s.slice(1);
  if (r.length > half || s.length > half) return null;

  const out = new Uint8Array(size);
  out.set(r, half - r.length);
  out.set(s, size - s.length);
  return out;
}

/**
 * Triggers native device biometric prompt (WebAuthn assertion) and verifies:
 * 1. Credential ID matches the enrolled student's credential.
 * 2. Fresh challenge and origin match in clientDataJSON.
 * 3. User Present (UP) and User Verified (UV) flags are set in authenticatorData.
 * 4. Cryptographic assertion signature matches stored SPKI public key (when available).
 */
export async function verifyBiometricCredential(
  stored: StoredBiometricCredential
): Promise<BiometricActionResult> {
  if (stored.requiresReverify) {
    return { ok: false, code: 'enrollment_changed' };
  }

  const caps = await detectBiometricCapabilities();
  if (!caps.available) {
    return { ok: false, code: 'enrollment_changed' };
  }

  try {
    const challenge = globalThis.crypto.getRandomValues(new Uint8Array(32));
    const expectedChallengeB64Url = bytesToBase64Url(challenge);
    const rpId = getWebAuthnRpId();

    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: toArrayBuffer(challenge),
        ...(rpId ? { rpId } : {}),
        allowCredentials: [
          {
            type: 'public-key',
            id: toArrayBuffer(base64UrlToBytes(stored.credentialId)),
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { ok: false, code: 'cancelled' };
    }

    const returnedId = bytesToBase64Url(new Uint8Array(assertion.rawId));
    if (returnedId !== stored.credentialId) {
      return { ok: false, code: 'enrollment_changed' };
    }

    const response = assertion.response as AuthenticatorAssertionResponse;
    const clientDataBytes = new Uint8Array(response.clientDataJSON);
    const authDataBytes = new Uint8Array(response.authenticatorData);
    const signatureBytes = new Uint8Array(response.signature);

    // Check clientDataJSON type, challenge, and origin
    const clientData = JSON.parse(new TextDecoder().decode(clientDataBytes)) as {
      type?: string;
      challenge?: string;
      origin?: string;
    };
    if (
      clientData.type !== 'webauthn.get' ||
      clientData.challenge !== expectedChallengeB64Url ||
      clientData.origin !== window.location.origin
    ) {
      return { ok: false, code: 'verification_failed' };
    }

    // Check authenticatorData flags: bit 0 (UP) and bit 2 (UV)
    if (authDataBytes.length < 37) {
      return { ok: false, code: 'verification_failed' };
    }
    const flags = authDataBytes[32];
    const userPresent = (flags & 0x01) !== 0;
    const userVerified = (flags & 0x04) !== 0;
    if (!userPresent || !userVerified) {
      return { ok: false, code: 'verification_failed' };
    }

    // Cryptographic signature verification against stored device public key
    if (stored.publicKeySpki && globalThis.crypto?.subtle) {
      const clientDataHash = new Uint8Array(
        await globalThis.crypto.subtle.digest('SHA-256', toArrayBuffer(clientDataBytes))
      );
      const signedPayload = new Uint8Array(authDataBytes.length + clientDataHash.length);
      signedPayload.set(authDataBytes, 0);
      signedPayload.set(clientDataHash, authDataBytes.length);

      const spkiBytes = base64UrlToBytes(stored.publicKeySpki);
      if (stored.algorithm === -7) {
        const key = await globalThis.crypto.subtle.importKey(
          'spki',
          toArrayBuffer(spkiBytes),
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify']
        );
        const rawSig = derToRawEcdsaSignature(signatureBytes, 64);
        if (!rawSig) {
          return { ok: false, code: 'verification_failed' };
        }
        const verified = await globalThis.crypto.subtle.verify(
          { name: 'ECDSA', hash: 'SHA-256' },
          key,
          toArrayBuffer(rawSig),
          toArrayBuffer(signedPayload)
        );
        if (!verified) {
          return { ok: false, code: 'verification_failed' };
        }
      } else if (stored.algorithm === -257) {
        const key = await globalThis.crypto.subtle.importKey(
          'spki',
          toArrayBuffer(spkiBytes),
          { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
          false,
          ['verify']
        );
        const verified = await globalThis.crypto.subtle.verify(
          'RSASSA-PKCS1-v1_5',
          key,
          toArrayBuffer(signatureBytes),
          toArrayBuffer(signedPayload)
        );
        if (!verified) {
          return { ok: false, code: 'verification_failed' };
        }
      }
    }

    return { ok: true };
  } catch (err) {
    const domErr = err as { name?: string; message?: string };
    const name = domErr?.name || '';
    const msg = (domErr?.message || '').toLowerCase();
    if (name === 'SecurityError' || msg.includes('permissions policy')) {
      return { ok: false, code: 'blocked_iframe' };
    }
    if (name === 'InvalidStateError' || name === 'NotFoundError' || name === 'UnknownError') {
      return { ok: false, code: 'enrollment_changed' };
    }
    if (name === 'NotAllowedError' || name === 'AbortError') {
      return { ok: false, code: caps.inIframe ? 'blocked_iframe' : 'cancelled' };
    }
    return { ok: false, code: 'verification_failed' };
  }
}
