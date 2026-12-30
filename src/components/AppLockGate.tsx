import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Delete,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useAppLock } from '../context/AppLockContext';
import { BrandMark } from './BrandMark';
import { PASSCODE_LENGTH } from '../lib/appLock';

type LockScreenView = 'biometric' | 'passcode' | 'password';
type SetupStep = 'create_pin' | 'confirm_pin' | 'activate_biometric';

function BiometricIcon({
  platform,
  className = 'w-14 h-14',
}: {
  platform: 'ios' | 'android' | 'desktop' | 'unsupported';
  className?: string;
}) {
  // Automatically match native device modality: never display fingerprint on Face ID iOS devices.
  if (platform === 'ios') {
    return <ScanFace className={className} />;
  }
  return <Fingerprint className={className} />;
}

function NumericKeypad({
  value,
  onDigit,
  onDelete,
  disabled,
}: {
  value: string;
  onDigit: (digit: string) => void;
  onDelete: () => void;
  disabled?: boolean;
}) {
  const rows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
  ];

  return (
    <div dir="ltr" className="w-full max-w-[280px] mx-auto space-y-3 select-none">
      {rows.map((row, idx) => (
        <div key={idx} className="grid grid-cols-3 gap-3">
          {row.map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={disabled || value.length >= PASSCODE_LENGTH}
              onClick={() => onDigit(digit)}
              className="h-14 sm:h-16 rounded-2xl bg-white/10 hover:bg-white/18 active:scale-95 disabled:opacity-40 border border-white/15 text-xl font-bold text-white transition-all cursor-pointer tabular-nums"
            >
              {digit}
            </button>
          ))}
        </div>
      ))}
      <div className="grid grid-cols-3 gap-3">
        <div />
        <button
          type="button"
          disabled={disabled || value.length >= PASSCODE_LENGTH}
          onClick={() => onDigit('0')}
          className="h-14 sm:h-16 rounded-2xl bg-white/10 hover:bg-white/18 active:scale-95 disabled:opacity-40 border border-white/15 text-xl font-bold text-white transition-all cursor-pointer tabular-nums"
        >
          0
        </button>
        <button
          type="button"
          disabled={disabled || value.length === 0}
          onClick={onDelete}
          aria-label="Backspace"
          className="h-14 sm:h-16 rounded-2xl bg-white/8 hover:bg-white/16 active:scale-95 disabled:opacity-30 border border-white/10 text-white/90 flex items-center justify-center transition-all cursor-pointer"
        >
          <Delete className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

function PinDots({ length, filled, hasError }: { length: number; filled: number; hasError?: boolean }) {
  return (
    <div dir="ltr" className="flex items-center justify-center gap-3.5" aria-hidden="true">
      {Array.from({ length }).map((_, idx) => {
        const isFilled = idx < filled;
        return (
          <span
            key={idx}
            className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
              hasError
                ? 'bg-[#FDA4AF] scale-110'
                : isFilled
                  ? 'bg-[#E4C981] scale-110 shadow-[0_0_12px_rgba(228,201,129,0.65)]'
                  : 'bg-white/20 border border-white/35'
            }`}
          />
        );
      })}
    </div>
  );
}

export function AppLockGate({ children }: { children: React.ReactNode }) {
  const { lang, navigate } = useApp();
  const { signOut } = useAuth();
  const {
    status,
    record,
    capabilities,
    hasBiometricEnabled,
    biometricRequiresReverify,
    remainingLockoutMs,
    setupPasscode,
    finishSetupWithoutBiometric,
    enrollBiometric,
    unlockWithBiometric,
    unlockWithPasscode,
    unlockWithAccountPassword,
    refreshCapabilities,
  } = useAppLock();

  const [view, setView] = useState<LockScreenView>('biometric');
  const [setupStep, setSetupStep] = useState<SetupStep>('create_pin');
  const [pinInput, setPinInput] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const autoPromptedRef = useRef(false);

  const isAr = lang === 'ar';

  // Reset UI view when transitioning into locked / needs_setup
  useEffect(() => {
    setErrorMsg('');
    setInfoMsg('');
    setPinInput('');
    setFirstPin('');
    setPasswordInput('');

    if (status === 'locked') {
      autoPromptedRef.current = false;
      if (hasBiometricEnabled && capabilities.available) {
        setView('biometric');
      } else if (biometricRequiresReverify) {
        setView('password');
        setInfoMsg(
          isAr
            ? 'تغيّرت إعدادات البصمة على جهازك. يرجى التحقق بكلمة مرور الحساب لإعادة تفعيلها.'
            : 'Biometric enrollment changed on your device. Please verify your account password to re-enable it.'
        );
      } else {
        setView('passcode');
      }
    } else if (status === 'needs_setup') {
      setSetupStep('create_pin');
    }
  }, [status, hasBiometricEnabled, biometricRequiresReverify, capabilities.available, isAr]);

  // Countdown timer for passcode brute-force lockout (reads authoritative lockedUntil timestamp)
  useEffect(() => {
    const lockedUntil = record?.lockedUntil ?? null;
    if (!lockedUntil || lockedUntil <= Date.now()) {
      setLockoutSeconds(0);
      return;
    }
    const tick = () => {
      const secs = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setLockoutSeconds(secs);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [record?.lockedUntil, remainingLockoutMs]);

  const handleBiometricUnlock = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      const result = await unlockWithBiometric();
      if (!result.ok) {
        if (result.code === 'enrollment_changed') {
          setView('password');
          setInfoMsg(
            isAr
              ? 'تغيّرت بيانات البصمة أو أُلغي تسجيلها على الجهاز. تحقّق بكلمة مرور الحساب لإعادة تفعيلها.'
              : 'Biometric enrollment changed on this device. Verify your account password to re-enable it.'
          );
        } else if (result.code === 'blocked_iframe') {
          setErrorMsg(
            isAr
              ? 'المتصفح المدمج لا يسمح بفتح البصمة هنا. استخدم رمز الدخول الشخصي أو افتح التطبيق في متصفح الجهاز.'
              : 'Biometric verification is restricted inside this embedded frame. Use your personal passcode or open in your device browser.'
          );
        } else if (result.code === 'verification_failed') {
          setErrorMsg(
            isAr
              ? 'تعذر التحقق من الهوية البيومترية. حاول مرة أخرى أو استخدم رمز الدخول.'
              : 'Biometric verification failed. Try again or enter your passcode.'
          );
        }
      }
    } finally {
      setBusy(false);
    }
  }, [busy, unlockWithBiometric, isAr]);

  // Automatically trigger native biometric prompt once when lock screen opens (never asks user to choose modality)
  useEffect(() => {
    if (
      status === 'locked' &&
      view === 'biometric' &&
      hasBiometricEnabled &&
      capabilities.available &&
      !capabilities.inIframe &&
      !autoPromptedRef.current
    ) {
      autoPromptedRef.current = true;
      const t = window.setTimeout(() => {
        void handleBiometricUnlock();
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [status, view, hasBiometricEnabled, capabilities.available, capabilities.inIframe, handleBiometricUnlock]);

  const handlePasscodeSubmit = useCallback(
    async (pin: string) => {
      if (busy || lockoutSeconds > 0) return;
      setBusy(true);
      setErrorMsg('');
      try {
        const res = await unlockWithPasscode(pin);
        if (!res.ok) {
          setPinInput('');
          if (res.reason === 'locked_out') {
            const secs = Math.ceil((res.lockoutMs ?? 30_000) / 1000);
            setLockoutSeconds(secs);
            setErrorMsg(
              isAr
                ? `تم إيقاف المحاولات مؤقتاً لحماية حسابك. حاول بعد ${secs} ثانية أو استخدم كلمة مرور الحساب.`
                : `Too many incorrect attempts. Try again in ${secs}s or use your account password.`
            );
          } else {
            const left = res.attemptsRemaining ?? 0;
            setErrorMsg(
              isAr
                ? `رمز الدخول غير صحيح.${left > 0 ? ` المتبقي ${left} محاولات.` : ''}`
                : `Incorrect passcode.${left > 0 ? ` ${left} attempts remaining.` : ''}`
            );
          }
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, lockoutSeconds, unlockWithPasscode, isAr]
  );

  const handleSetupDigit = useCallback(
    async (digit: string) => {
      if (busy || pinInput.length >= PASSCODE_LENGTH) return;
      setErrorMsg('');
      const next = pinInput + digit;
      setPinInput(next);
      if (next.length < PASSCODE_LENGTH) return;

      if (setupStep === 'create_pin') {
        if (/^(\d)\1{5}$/.test(next)) {
          setPinInput('');
          setErrorMsg(
            isAr ? 'اختر رمزاً أقوى من أرقام متكررة.' : 'Choose a stronger passcode than repeated digits.'
          );
          return;
        }
        const digits = next.split('').map(Number);
        const asc = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
        const desc = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
        if (asc || desc) {
          setPinInput('');
          setErrorMsg(
            isAr ? 'اختر رمزاً غير متسلسل لحماية حسابك.' : 'Avoid sequential passcodes like 123456.'
          );
          return;
        }
        setFirstPin(next);
        setPinInput('');
        setSetupStep('confirm_pin');
      } else if (setupStep === 'confirm_pin') {
        if (next !== firstPin) {
          setPinInput('');
          setFirstPin('');
          setSetupStep('create_pin');
          setErrorMsg(
            isAr ? 'الرمزان غير متطابقين. حاول مرة أخرى.' : 'Passcodes do not match. Please try again.'
          );
          return;
        }
        setBusy(true);
        try {
          const saved = await setupPasscode(next);
          if (!saved.ok) {
            setPinInput('');
            setFirstPin('');
            setSetupStep('create_pin');
            setErrorMsg(
              isAr ? 'تعذر حفظ رمز الدخول. حاول مرة أخرى.' : 'Could not save passcode. Please try again.'
            );
            return;
          }
          await refreshCapabilities();
          setPinInput('');
          setSetupStep('activate_biometric');
        } finally {
          setBusy(false);
        }
      }
    },
    [busy, pinInput, setupStep, firstPin, setupPasscode, refreshCapabilities, isAr]
  );

  const handleUnlockDigit = useCallback(
    (digit: string) => {
      if (busy || lockoutSeconds > 0 || pinInput.length >= PASSCODE_LENGTH) return;
      setErrorMsg('');
      const next = pinInput + digit;
      setPinInput(next);
      if (next.length === PASSCODE_LENGTH) {
        void handlePasscodeSubmit(next);
      }
    },
    [busy, lockoutSeconds, pinInput, handlePasscodeSubmit]
  );

  const handlePasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await unlockWithAccountPassword(passwordInput);
      if (!res.ok) {
        setErrorMsg(
          isAr
            ? 'كلمة مرور الحساب غير صحيحة. يرجى التأكد والمحاولة مجدداً.'
            : 'Incorrect account password. Please verify and try again.'
        );
      } else {
        setPasswordInput('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEnrollBiometric = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await enrollBiometric();
      if (!res.ok) {
        if (res.code === 'blocked_iframe') {
          setErrorMsg(
            isAr
              ? 'لا يمكن تفعيل البصمة داخل هذا الإطار المدمج. تم تفعيل رمز الدخول الشخصي ويمكنك تفعيل البصمة عند فتح التطبيق مباشرة في متصفح جهازك.'
              : 'Biometrics cannot be registered inside this embedded frame. Your personal passcode is active; open the app directly in your device browser to enable biometrics.'
          );
        } else if (res.code === 'unsupported') {
          setErrorMsg(
            isAr
              ? 'هذا الجهاز أو المتصفح لا يدعم المصادقة البيومترية المسجّلة حالياً. سيعمل قفل التطبيق برمز الدخول الشخصي.'
              : 'No enrolled biometric authenticator is available on this device. App Lock will stay protected with your personal passcode.'
          );
        } else if (res.code === 'cancelled') {
          setErrorMsg(
            isAr
              ? 'تم إلغاء تفعيل البصمة. يمكنك المحاولة مجدداً أو المتابعة برمز الدخول الشخصي.'
              : 'Biometric activation was cancelled. Try again or continue with your personal passcode.'
          );
        } else {
          setErrorMsg(
            isAr
              ? 'تعذر تفعيل المصادقة البيومترية حالياً. يمكنك المتابعة برمز الدخول الشخصي.'
              : 'Unable to enable biometric authentication right now. You can continue with your personal passcode.'
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('home', { bypassGate: true });
  };

  // Guests and unlocked students access the app normally.
  if (status === 'disabled' || status === 'unlocked') {
    return <>{children}</>;
  }

  // Biometric copy adapts automatically without forcing manual selection.
  const biometricTitle =
    capabilities.platform === 'ios'
      ? isAr
        ? 'المصادقة عبر Face ID'
        : 'Unlock with Face ID'
      : isAr
        ? 'المصادقة البيومترية'
        : 'Biometric Authentication';

  const biometricPrompt =
    capabilities.platform === 'ios'
      ? isAr
        ? 'تحقق باستخدام Face ID للوصول إلى حسابك الطلابي'
        : 'Authenticate with Face ID to access your student account'
      : capabilities.platform === 'android'
        ? isAr
          ? 'استخدم بصمة الإصبع أو المصادقة الآمنة لجهازك للوصول إلى حسابك'
          : 'Use your device fingerprint or secure biometric prompt to unlock'
        : isAr
          ? 'تحقق باستخدام المصادقة البيومترية لجهازك للوصول إلى حسابك'
          : 'Authenticate with your device biometrics to access your account';

  // First-login mandatory activation flow (does NOT expose protected children underneath!)
  if (status === 'needs_setup') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'تفعيل قفل التطبيق' : 'Activate App Lock'}
        className="fixed inset-0 z-[100] min-h-[100dvh] tp-splash-wallpaper text-white flex flex-col items-center justify-between px-5 py-8 overflow-y-auto"
      >
        <div className="flex flex-col items-center text-center gap-2">
          <BrandMark size={56} variant="gold" />
          <div className="text-lg font-extrabold tracking-tight">TULLAB PRO</div>
          <div className="text-xs text-[#E4C981] font-semibold">
            {isAr ? 'حماية حسابك الطلابي' : 'Protect Your Student Account'}
          </div>
        </div>

        <div className="w-full max-w-sm my-6 space-y-6 text-center">
          {setupStep === 'create_pin' || setupStep === 'confirm_pin' ? (
            <>
              <div className="space-y-2">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-white/10 border border-[#E4C981]/30 flex items-center justify-center text-[#E4C981]">
                  <ShieldCheck className="w-8 h-8" />
                </div>
                <h1 className="text-xl font-extrabold">
                  {setupStep === 'create_pin'
                    ? isAr
                      ? 'إنشاء رمز الدخول الشخصي'
                      : 'Create Personal Passcode'
                    : isAr
                      ? 'تأكيد رمز الدخول الشخصي'
                      : 'Confirm Personal Passcode'}
                </h1>
                <p className="text-xs text-white/80 leading-relaxed">
                  {setupStep === 'create_pin'
                    ? isAr
                      ? 'اختر رمزاً من 6 أرقام كوسيلة احتياطية مشفّرة لا تُحفظ كنص واضح أبداً.'
                      : 'Choose a 6-digit personal passcode as your encrypted fallback method.'
                    : isAr
                      ? 'أعد إدخال نفس الرمز المكوّن من 6 أرقام للتأكيد.'
                      : 'Re-enter the same 6-digit passcode to confirm.'}
                </p>
              </div>

              <PinDots length={PASSCODE_LENGTH} filled={pinInput.length} hasError={Boolean(errorMsg)} />

              {errorMsg && (
                <p role="alert" className="text-xs font-semibold text-[#FDA4AF] min-h-[20px]">
                  {errorMsg}
                </p>
              )}

              <NumericKeypad
                value={pinInput}
                onDigit={(d) => void handleSetupDigit(d)}
                onDelete={() => setPinInput((p) => p.slice(0, -1))}
                disabled={busy}
              />
            </>
          ) : (
            <div className="space-y-6">
              <div className="w-24 h-24 mx-auto rounded-3xl bg-white/10 border border-[#E4C981]/35 flex items-center justify-center text-[#E4C981] shadow-xl">
                <BiometricIcon platform={capabilities.platform} className="w-12 h-12" />
              </div>

              <div className="space-y-2">
                <h1 className="text-xl font-extrabold">
                  {capabilities.available ? biometricTitle : isAr ? 'تم تفعيل رمز الدخول' : 'Passcode Activated'}
                </h1>
                <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                  {capabilities.available
                    ? biometricPrompt
                    : isAr
                      ? 'لا توجد بصمة أو Face ID مسجّلة على هذا الجهاز حالياً. سيُقفل التطبيق تلقائياً برمز الدخول الشخصي.'
                      : 'No enrolled biometric authenticator was detected on this device. Your app is protected with your personal passcode.'}
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl bg-[#3A1622]/90 border border-[#FDA4AF]/40 px-4 py-3 text-xs text-[#FDA4AF] leading-relaxed"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-3">
                {capabilities.available && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleEnrollBiometric()}
                    className="w-full min-h-[50px] rounded-2xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <BiometricIcon platform={capabilities.platform} className="w-5 h-5" />
                    )}
                    <span>{isAr ? 'تفعيل الآن' : 'Enable Now'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={finishSetupWithoutBiometric}
                  className="w-full min-h-[46px] rounded-2xl bg-white/10 hover:bg-white/18 border border-white/20 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>
                    {capabilities.available
                      ? isAr
                        ? 'المتابعة برمز الدخول الآن'
                        : 'Continue with Passcode'
                      : isAr
                        ? 'الدخول إلى التطبيق'
                        : 'Enter App'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="text-xs font-semibold text-white/70 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
        </button>
      </div>
    );
  }

  // Locked screen (never renders protected children behind it!)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'التطبيق مقفل' : 'App Locked'}
      className="fixed inset-0 z-[100] min-h-[100dvh] tp-splash-wallpaper text-white flex flex-col items-center justify-between px-5 py-8 overflow-y-auto"
    >
      {/* Top: TULLAB PRO Logo & App Name */}
      <div className="flex flex-col items-center text-center gap-2.5 pt-2">
        <BrandMark size={64} variant="gold" />
        <h1 className="text-xl font-extrabold tracking-tight text-white">TULLAB PRO</h1>
      </div>

      {/* Center: Automatic Biometric Screen / Numeric Passcode / Account Password */}
      <div className="w-full max-w-sm my-auto py-6 space-y-6 text-center">
        {view === 'biometric' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBiometricUnlock()}
              aria-label={biometricTitle}
              className="w-28 h-28 mx-auto rounded-[32px] bg-white/10 hover:bg-white/16 active:scale-95 border border-[#E4C981]/40 text-[#E4C981] flex items-center justify-center shadow-[0_16px_48px_rgba(0,0,0,0.3)] transition-all cursor-pointer disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="w-12 h-12 animate-spin" />
              ) : (
                <BiometricIcon platform={capabilities.platform} className="w-14 h-14" />
              )}
            </button>

            <div className="space-y-2">
              <h2 className="text-lg sm:text-xl font-extrabold">{biometricTitle}</h2>
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                {biometricPrompt}
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl bg-[#3A1622]/90 border border-[#FDA4AF]/40 px-4 py-3 text-xs text-[#FDA4AF] leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBiometricUnlock()}
              className="w-full min-h-[48px] rounded-2xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] text-sm font-extrabold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              <span>{isAr ? 'فتح التطبيق الآن' : 'Authenticate Now'}</span>
            </button>
          </>
        )}

        {view === 'passcode' && (
          <>
            <div className="space-y-2">
              <h2 className="text-lg sm:text-xl font-extrabold">
                {isAr ? 'أدخل رمز الدخول الشخصي' : 'Enter Your Passcode'}
              </h2>
              <p className="text-xs text-white/75">
                {lockoutSeconds > 0
                  ? isAr
                    ? `محاولات متكررة. انتظر ${lockoutSeconds} ثانية`
                    : `Locked out. Wait ${lockoutSeconds}s`
                  : isAr
                    ? 'أدخل الرمز المكوّن من 6 أرقام للمتابعة'
                    : 'Enter your 6-digit personal passcode'}
              </p>
            </div>

            <PinDots
              length={PASSCODE_LENGTH}
              filled={pinInput.length}
              hasError={Boolean(errorMsg) || lockoutSeconds > 0}
            />

            {errorMsg && (
              <p role="alert" className="text-xs font-semibold text-[#FDA4AF] min-h-[20px]">
                {errorMsg}
              </p>
            )}

            <NumericKeypad
              value={pinInput}
              onDigit={handleUnlockDigit}
              onDelete={() => setPinInput((p) => p.slice(0, -1))}
              disabled={busy || lockoutSeconds > 0}
            />
          </>
        )}

        {view === 'password' && (
          <form onSubmit={handlePasswordUnlock} className="space-y-4 text-start">
            <div className="text-center space-y-1.5">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-white/10 border border-[#E4C981]/30 flex items-center justify-center text-[#E4C981]">
                <KeyRound className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-extrabold">
                {isAr ? 'التحقق بكلمة مرور الحساب' : 'Use Account Password'}
              </h2>
              <p className="text-xs text-white/75 leading-relaxed">
                {infoMsg ||
                  (isAr
                    ? 'أدخل كلمة مرور حسابك في طلاب برو للتحقق وفتح التطبيق.'
                    : 'Enter your TULLAB PRO account password to verify and unlock.')}
              </p>
            </div>

            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                autoComplete="current-password"
                required
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[48px] pl-4 pr-11 rounded-2xl bg-white/10 border border-white/25 text-white placeholder:text-white/40 text-sm focus:outline-none focus:ring-2 focus:ring-[#E4C981]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-semibold text-[#FDA4AF] text-center">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-2xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isAr ? 'تحقق وفتح التطبيق' : 'Verify & Unlock'}</span>
            </button>
          </form>
        )}
      </div>

      {/* Bottom actions */}
      <div className="w-full max-w-sm space-y-2.5">
        {view !== 'passcode' ? (
          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setPinInput('');
              setView('passcode');
            }}
            className="w-full min-h-[48px] rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <KeyRound className="w-4 h-4" />
            <span>{isAr ? 'إدخال رمز الدخول' : 'Enter Passcode'}</span>
          </button>
        ) : (
          hasBiometricEnabled &&
          capabilities.available && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setView('biometric');
              }}
              className="w-full min-h-[46px] rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <BiometricIcon platform={capabilities.platform} className="w-4 h-4" />
              <span>{biometricTitle}</span>
            </button>
          )
        )}

        <div className="flex items-center justify-center gap-5 pt-1 text-xs font-semibold text-white/75">
          {view !== 'password' && (
            <button
              type="button"
              onClick={() => {
                setErrorMsg('');
                setInfoMsg('');
                setPasswordInput('');
                setView('password');
              }}
              className="hover:text-white underline underline-offset-4 cursor-pointer"
            >
              {isAr ? 'استخدام كلمة مرور الحساب' : 'Use Account Password'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isAr ? 'تسجيل الخروج' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
