import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import {
  clearPasscodeFailures,
  detectBiometricCapabilities,
  getRemainingLockoutMs,
  hashPasscode,
  loadAppLockRecord,
  recordFailedPasscodeAttempt,
  registerBiometricCredential,
  saveAppLockRecord,
  validateNewPasscode,
  verifyBiometricCredential,
  verifyPasscodeAgainstRecord,
  type BiometricActionResult,
  type BiometricCapabilities,
  type StoredAppLockRecord,
} from '../lib/appLock';

export type AppLockStatus = 'disabled' | 'needs_setup' | 'locked' | 'unlocked';

export interface PasscodeUnlockResult {
  ok: boolean;
  reason?: 'invalid' | 'locked_out' | 'no_record';
  lockoutMs?: number;
  attemptsRemaining?: number;
}

export interface PasswordVerifyResult {
  ok: boolean;
  error?: string;
}

interface AppLockContextValue {
  status: AppLockStatus;
  record: StoredAppLockRecord | null;
  capabilities: BiometricCapabilities;
  hasBiometricEnabled: boolean;
  biometricRequiresReverify: boolean;
  remainingLockoutMs: number;
  passwordVerifiedForRecovery: boolean;
  lockNow: () => void;
  refreshCapabilities: () => Promise<BiometricCapabilities>;
  setupPasscode: (passcode: string) => Promise<{ ok: boolean; reason?: 'format' | 'weak' | 'error' }>;
  finishSetupWithoutBiometric: () => void;
  enrollBiometric: () => Promise<BiometricActionResult>;
  unlockWithBiometric: () => Promise<BiometricActionResult>;
  unlockWithPasscode: (passcode: string) => Promise<PasscodeUnlockResult>;
  verifyAccountPassword: (password: string) => Promise<PasswordVerifyResult>;
  unlockWithAccountPassword: (password: string) => Promise<PasswordVerifyResult>;
  changePasscode: (nextPasscode: string) => Promise<{ ok: boolean; reason?: 'format' | 'weak' | 'error' }>;
  clearRecoveryFlag: () => void;
}

const DEFAULT_CAPABILITIES: BiometricCapabilities = {
  available: false,
  platform: 'unsupported',
  inIframe: false,
  reason: 'unsupported_browser',
};

const AppLockContext = createContext<AppLockContextValue | null>(null);

export function AppLockProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, isAuthenticated, isVerifiedMember, loading: authLoading } = useAuth();
  const userId = isAuthenticated && isVerifiedMember ? user?.id ?? null : null;
  const userEmail = user?.email ?? profile?.email ?? '';
  const userDisplayName = profile?.full_name || userEmail || 'Student';

  const [record, setRecord] = useState<StoredAppLockRecord | null>(null);
  const [status, setStatus] = useState<AppLockStatus>('disabled');
  const [capabilities, setCapabilities] = useState<BiometricCapabilities>(DEFAULT_CAPABILITIES);
  const [passwordVerifiedForRecovery, setPasswordVerifiedForRecovery] = useState(false);

  const activeUserIdRef = useRef<string | null>(null);
  const biometricPromptActiveRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshCapabilities = useCallback(async (): Promise<BiometricCapabilities> => {
    const caps = await detectBiometricCapabilities();
    if (mountedRef.current) setCapabilities(caps);
    return caps;
  }, []);

  useEffect(() => {
    void refreshCapabilities();
  }, [refreshCapabilities]);

  // Reset and load per-student lock state whenever the authenticated user changes or logs out.
  useEffect(() => {
    if (authLoading) return;

    if (!userId) {
      activeUserIdRef.current = null;
      setRecord(null);
      setStatus('disabled');
      setPasswordVerifiedForRecovery(false);
      return;
    }

    if (activeUserIdRef.current === userId) {
      return;
    }

    activeUserIdRef.current = userId;
    setPasswordVerifiedForRecovery(false);
    const loaded = loadAppLockRecord(userId);
    setRecord(loaded);
    setStatus(loaded ? 'locked' : 'needs_setup');
  }, [userId, authLoading]);

  // Immediately lock the app whenever it enters the background or is hidden/switched away.
  useEffect(() => {
    if (!userId) return;

    const lockIfConfigured = () => {
      if (biometricPromptActiveRef.current) return;
      if (!activeUserIdRef.current) return;
      const current = loadAppLockRecord(activeUserIdRef.current);
      if (current) {
        setRecord(current);
        setPasswordVerifiedForRecovery(false);
        setStatus((prev) => (prev === 'needs_setup' ? prev : 'locked'));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lockIfConfigured();
      } else if (document.visibilityState === 'visible') {
        void refreshCapabilities();
      }
    };

    const handlePageHide = () => {
      lockIfConfigured();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [userId, refreshCapabilities]);

  const lockNow = useCallback(() => {
    if (!userId) return;
    const current = loadAppLockRecord(userId);
    if (!current) {
      setStatus('needs_setup');
      return;
    }
    setRecord(current);
    setPasswordVerifiedForRecovery(false);
    setStatus('locked');
  }, [userId]);

  const setupPasscode = useCallback(
    async (passcode: string): Promise<{ ok: boolean; reason?: 'format' | 'weak' | 'error' }> => {
      if (!userId) return { ok: false, reason: 'error' };
      const check = validateNewPasscode(passcode);
      if (!check.valid) return { ok: false, reason: check.reason };

      try {
        const hashed = await hashPasscode(passcode);
        const nowIso = new Date().toISOString();
        const existing = loadAppLockRecord(userId);
        const nextRecord: StoredAppLockRecord = {
          version: 1,
          userId,
          passcodeHash: hashed.hash,
          passcodeSalt: hashed.salt,
          passcodeIterations: hashed.iterations,
          passcodeLength: passcode.length,
          failedAttempts: 0,
          lockedUntil: null,
          biometric: existing?.biometric ?? null,
          setupCompletedAt: existing?.setupCompletedAt ?? nowIso,
          updatedAt: nowIso,
        };
        saveAppLockRecord(nextRecord);
        setRecord(nextRecord);
        return { ok: true };
      } catch {
        return { ok: false, reason: 'error' };
      }
    },
    [userId]
  );

  const finishSetupWithoutBiometric = useCallback(() => {
    if (!userId) return;
    const current = loadAppLockRecord(userId);
    if (current) {
      setRecord(current);
      setStatus('unlocked');
    }
  }, [userId]);

  const enrollBiometric = useCallback(async (): Promise<BiometricActionResult> => {
    if (!userId) return { ok: false, code: 'unknown' };
    const current = loadAppLockRecord(userId);
    if (!current) return { ok: false, code: 'unknown' };

    biometricPromptActiveRef.current = true;
    try {
      const result = await registerBiometricCredential({
        userId,
        email: userEmail,
        displayName: userDisplayName,
      });
      if (result.ok && result.credential) {
        const updated: StoredAppLockRecord = {
          ...current,
          biometric: result.credential,
          updatedAt: new Date().toISOString(),
        };
        saveAppLockRecord(updated);
        setRecord(updated);
        setPasswordVerifiedForRecovery(false);
        setStatus('unlocked');
      }
      return result;
    } finally {
      window.setTimeout(() => {
        biometricPromptActiveRef.current = false;
      }, 300);
    }
  }, [userId, userEmail, userDisplayName]);

  const unlockWithBiometric = useCallback(async (): Promise<BiometricActionResult> => {
    if (!userId) return { ok: false, code: 'unknown' };
    const current = loadAppLockRecord(userId);
    if (!current?.biometric) return { ok: false, code: 'unsupported' };

    biometricPromptActiveRef.current = true;
    try {
      const result = await verifyBiometricCredential(current.biometric);
      if (result.ok) {
        const cleaned = clearPasscodeFailures(current);
        setRecord(cleaned);
        setPasswordVerifiedForRecovery(false);
        setStatus('unlocked');
        return { ok: true };
      }

      if (result.code === 'enrollment_changed') {
        const flagged: StoredAppLockRecord = {
          ...current,
          biometric: {
            ...current.biometric,
            requiresReverify: true,
          },
          updatedAt: new Date().toISOString(),
        };
        saveAppLockRecord(flagged);
        setRecord(flagged);
      }
      return result;
    } finally {
      window.setTimeout(() => {
        biometricPromptActiveRef.current = false;
      }, 300);
    }
  }, [userId]);

  const unlockWithPasscode = useCallback(
    async (passcode: string): Promise<PasscodeUnlockResult> => {
      if (!userId) return { ok: false, reason: 'no_record' };
      const current = loadAppLockRecord(userId);
      if (!current) return { ok: false, reason: 'no_record' };

      const remaining = getRemainingLockoutMs(current);
      if (remaining > 0) {
        return { ok: false, reason: 'locked_out', lockoutMs: remaining, attemptsRemaining: 0 };
      }

      const valid = await verifyPasscodeAgainstRecord(passcode, current);
      if (valid) {
        const cleaned = clearPasscodeFailures(current);
        setRecord(cleaned);
        setPasswordVerifiedForRecovery(false);
        setStatus('unlocked');
        return { ok: true };
      }

      const { nextRecord, lockoutMs, attemptsRemaining } = recordFailedPasscodeAttempt(current);
      setRecord(nextRecord);
      return {
        ok: false,
        reason: lockoutMs > 0 ? 'locked_out' : 'invalid',
        lockoutMs,
        attemptsRemaining,
      };
    },
    [userId]
  );

  const verifyAccountPassword = useCallback(
    async (password: string): Promise<PasswordVerifyResult> => {
      if (!userId || !userEmail) {
        return { ok: false, error: 'NO_ACCOUNT' };
      }
      if (!supabase) {
        return { ok: false, error: 'BACKEND_UNAVAILABLE' };
      }
      if (!password) {
        return { ok: false, error: 'EMPTY_PASSWORD' };
      }
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: userEmail,
          password,
        });
        if (error || !data.user || data.user.id !== userId) {
          return { ok: false, error: error?.message || 'INVALID_CREDENTIALS' };
        }
        setPasswordVerifiedForRecovery(true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'VERIFY_FAILED' };
      }
    },
    [userId, userEmail]
  );

  const unlockWithAccountPassword = useCallback(
    async (password: string): Promise<PasswordVerifyResult> => {
      const res = await verifyAccountPassword(password);
      if (!res.ok) return res;
      if (userId) {
        const current = loadAppLockRecord(userId);
        if (current) {
          const cleaned = clearPasscodeFailures(current);
          setRecord(cleaned);
          setStatus('unlocked');
        } else {
          setStatus('needs_setup');
        }
      }
      return { ok: true };
    },
    [verifyAccountPassword, userId]
  );

  const changePasscode = useCallback(
    async (nextPasscode: string): Promise<{ ok: boolean; reason?: 'format' | 'weak' | 'error' }> => {
      const res = await setupPasscode(nextPasscode);
      if (res.ok) {
        setPasswordVerifiedForRecovery(false);
        setStatus('unlocked');
      }
      return res;
    },
    [setupPasscode]
  );

  const clearRecoveryFlag = useCallback(() => {
    setPasswordVerifiedForRecovery(false);
  }, []);

  const hasBiometricEnabled = Boolean(record?.biometric && !record.biometric.requiresReverify);
  const biometricRequiresReverify = Boolean(record?.biometric?.requiresReverify);
  const remainingLockoutMs = getRemainingLockoutMs(record);

  const value = useMemo<AppLockContextValue>(
    () => ({
      status,
      record,
      capabilities,
      hasBiometricEnabled,
      biometricRequiresReverify,
      remainingLockoutMs,
      passwordVerifiedForRecovery,
      lockNow,
      refreshCapabilities,
      setupPasscode,
      finishSetupWithoutBiometric,
      enrollBiometric,
      unlockWithBiometric,
      unlockWithPasscode,
      verifyAccountPassword,
      unlockWithAccountPassword,
      changePasscode,
      clearRecoveryFlag,
    }),
    [
      status,
      record,
      capabilities,
      hasBiometricEnabled,
      biometricRequiresReverify,
      remainingLockoutMs,
      passwordVerifiedForRecovery,
      lockNow,
      refreshCapabilities,
      setupPasscode,
      finishSetupWithoutBiometric,
      enrollBiometric,
      unlockWithBiometric,
      unlockWithPasscode,
      verifyAccountPassword,
      unlockWithAccountPassword,
      changePasscode,
      clearRecoveryFlag,
    ]
  );

  return <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>;
}

export function useAppLock() {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock must be used inside AppLockProvider');
  return ctx;
}
