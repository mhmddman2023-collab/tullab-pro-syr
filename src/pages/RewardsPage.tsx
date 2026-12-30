import React, { useEffect, useRef, useState } from 'react';
import { Award, Check, Copy, Loader2, QrCode, Share2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  applyReferralCode,
  fetchPointsHistory,
  fetchReferrals,
} from '../services/dataService';
import {
  requestStudentQrToken,
  revokeStudentQrToken,
  type StudentQrTokenPayload,
} from '../services/studentQrService';
import { StudentQrModal } from '../components/rewards/StudentQrModal';
import { toUserFriendlyError } from '../lib/errors';
import type { PointsTransaction, ReferralRecord } from '../types';

export function RewardsPage() {
  const { t, lang, showToast } = useApp();
  const { user, profile, refreshProfile } = useAuth();

  const [transactions, setTransactions] = useState<PointsTransaction[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [applying, setApplying] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // Student QR state kept strictly in memory (never stored in localStorage/sessionStorage)
  const [qrOpen, setQrOpen] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrMutating, setQrMutating] = useState<'regenerate' | 'revoke' | null>(null);
  const [qrRevoked, setQrRevoked] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrTokenData, setQrTokenData] = useState<StudentQrTokenPayload | null>(null);
  const qrInFlightRef = useRef(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Clear in-memory QR token immediately when the authenticated user changes or signs out
  useEffect(() => {
    setQrOpen(false);
    setQrTokenData(null);
    setQrRevoked(false);
    setQrError('');
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setTransactions([]);
      setReferrals([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([fetchPointsHistory(user.id), fetchReferrals(user.id)])
      .then(([txs, refs]) => {
        if (!active) return;
        setTransactions(txs);
        setReferrals(refs);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleCopy = async () => {
    if (!profile?.referral_code) return;
    try {
      await navigator.clipboard.writeText(profile.referral_code);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      showToast(profile.referral_code, 'info');
    }
  };

  const handleShare = async () => {
    if (!profile?.referral_code) return;
    const text =
      lang === 'ar'
        ? `انضم إلى تطبيق طلاب برو باستخدام رمز الإحالة الخاص بي: ${profile.referral_code}`
        : `Join TULLAB PRO using my referral code: ${profile.referral_code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: t.brand, text });
        return;
      } catch {
        // user dismissed
      }
    }
    handleCopy();
  };

  const handleApplyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || applying) return;
    setApplying(true);
    try {
      const res = await applyReferralCode(codeInput);
      if (res.ok) {
        showToast(
          lang === 'ar'
            ? 'تم تطبيق رمز الإحالة بنجاح.'
            : 'Referral code applied successfully.',
          'success'
        );
        setCodeInput('');
        await refreshProfile();
      } else {
        const msg =
          res.reason === 'already_referred'
            ? lang === 'ar'
              ? 'تم استخدام رمز إحالة لهذا الحساب مسبقاً.'
              : 'A referral code has already been used for this account.'
            : res.reason === 'self_referral'
              ? lang === 'ar'
                ? 'لا يمكنك استخدام رمز الإحالة الخاص بك.'
                : 'You cannot use your own referral code.'
              : lang === 'ar'
                ? 'رمز الإحالة غير صحيح.'
                : 'Invalid referral code.';
        showToast(msg, 'error');
      }
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      setApplying(false);
    }
  };

  const fetchQrToken = async (action: 'issue' | 'regenerate') => {
    if (qrInFlightRef.current) return;
    if (!user) {
      setQrError(
        lang === 'ar'
          ? 'يرجى تسجيل الدخول أولاً لعرض رمز QR الخاص بك.'
          : 'Please sign in first to view your QR code.'
      );
      return;
    }

    qrInFlightRef.current = true;
    setQrError('');
    if (action === 'issue') {
      setQrLoading(true);
    } else {
      setQrMutating('regenerate');
    }

    try {
      const payload = await requestStudentQrToken(action, lang);
      setQrTokenData(payload);
      setQrRevoked(false);
      if (action === 'regenerate') {
        showToast(t.rewards.qrRegeneratedToast, 'success');
      }
    } catch (err) {
      setQrTokenData(null);
      setQrError(toUserFriendlyError(err, lang));
    } finally {
      qrInFlightRef.current = false;
      setQrLoading(false);
      setQrMutating(null);
    }
  };

  const handleOpenQr = () => {
    setQrOpen(true);
    if (qrTokenData && !qrRevoked && !qrError) {
      const notExpired =
        !qrTokenData.expiresAt || new Date(qrTokenData.expiresAt).getTime() > Date.now();
      if (notExpired) return;
    }
    void fetchQrToken('issue');
  };

  const handleRevokeQr = async () => {
    if (qrInFlightRef.current || !user) return;
    qrInFlightRef.current = true;
    setQrError('');
    setQrMutating('revoke');
    try {
      await revokeStudentQrToken(lang);
      setQrTokenData(null);
      setQrRevoked(true);
      showToast(t.rewards.qrRevokedToast, 'info');
    } catch (err) {
      setQrError(toUserFriendlyError(err, lang));
    } finally {
      qrInFlightRef.current = false;
      setQrMutating(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.rewards.title}
        </h1>
        <p className="text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1">{t.rewards.subtitle}</p>
      </div>

      {/* Points & Referral Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="tp-hero-wallpaper rounded-3xl p-6 text-white flex flex-col justify-between gap-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white/80">
              {t.rewards.currentBalance}
            </span>
            <Award className="w-6 h-6 text-[#E4C981]" />
          </div>
          <div className="text-4xl font-extrabold tabular-nums">
            {profile?.points_balance ?? 0}{' '}
            <span className="text-base font-semibold text-[#E4C981]">{t.home.pointsUnit}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-[#6D6282] dark:text-[#ACA0C3] mb-1">
              {t.rewards.referralCodeLabel}
            </div>
            <div dir="ltr" className="text-2xl font-mono-tabular font-bold text-[#3D1F69] dark:text-[#E4C981] tracking-wider">
              {profile?.referral_code || '—'}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? t.rewards.copied : t.rewards.copyCode}</span>
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] hover:bg-[#E7DDF7] dark:hover:bg-[#32254E] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>{t.rewards.shareCode}</span>
            </button>
          </div>
        </div>

        {/* Dedicated Student QR Action Card (next to Referral Code card) */}
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs font-semibold text-[#6D6282] dark:text-[#ACA0C3]">
              {t.rewards.qrCardLabel}
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenQr}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span>{t.rewards.showQrCode}</span>
          </button>
        </div>
      </div>

      {/* Apply Referral Code */}
      {!profile?.referred_by && (
        <form
          onSubmit={handleApplyCode}
          className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3"
        >
          <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.rewards.applyCodeTitle}
          </h2>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              dir="ltr"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder={t.rewards.applyCodePlaceholder}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm font-mono-tabular uppercase"
            />
            <button
              type="submit"
              disabled={applying}
              className="min-h-[44px] px-6 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              {applying && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{t.rewards.applyCodeBtn}</span>
            </button>
          </div>
        </form>
      )}

      {/* History & Referrals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3">
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.rewards.historyTitle}
          </h2>
          {loading ? (
            <div className="h-24 rounded-2xl bg-[#F6F3FA] dark:bg-[#221936] animate-pulse" />
          ) : transactions.length === 0 ? (
            <p className="text-xs text-[#6D6282] dark:text-[#ACA0C3] py-6 text-center">
              {t.rewards.noTransactions}
            </p>
          ) : (
            <div className="divide-y divide-[#F0ECF7] dark:divide-[#2A2040]">
              {transactions.map((tx) => (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                      {lang === 'ar'
                        ? tx.description_ar
                        : tx.description_en || tx.description_ar}
                    </div>
                    <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3]">
                      {t.rewards.txTypes[tx.tx_type]} ·{' '}
                      {new Date(tx.created_at).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}
                    </div>
                  </div>
                  <span
                    className={`text-sm font-extrabold font-mono-tabular shrink-0 ${
                      tx.amount >= 0
                        ? 'text-[#1F6A41] dark:text-[#8BE0B0]'
                        : 'text-[#9E2242] dark:text-[#F5A8BA]'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
              {t.rewards.referralsTitle}
            </h2>
            <Users className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />
          </div>
          {loading ? (
            <div className="h-24 rounded-2xl bg-[#F6F3FA] dark:bg-[#221936] animate-pulse" />
          ) : referrals.length === 0 ? (
            <p className="text-xs text-[#6D6282] dark:text-[#ACA0C3] py-6 text-center">
              {t.rewards.noReferrals}
            </p>
          ) : (
            <div className="divide-y divide-[#F0ECF7] dark:divide-[#2A2040]">
              {referrals.map((ref) => (
                <div key={ref.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="text-xs text-[#5C5172] dark:text-[#C5BCD9]">
                    {t.rewards.refStatuses[ref.status]} ·{' '}
                    {new Date(ref.created_at).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}
                  </div>
                  <span className="text-xs font-bold font-mono-tabular text-[#4F2987] dark:text-[#E4C981]">
                    +{ref.reward_points}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <StudentQrModal
        open={qrOpen}
        loading={qrLoading}
        mutating={qrMutating}
        revoked={qrRevoked}
        errorMsg={qrError}
        tokenData={qrTokenData}
        onClose={() => setQrOpen(false)}
        onRetry={() => void fetchQrToken('issue')}
        onRegenerate={() => void fetchQrToken('regenerate')}
        onRevoke={() => void handleRevokeQr()}
      />
    </div>
  );
}
