import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Check, Copy, Loader2, QrCode, Share2, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  applyReferralCode,
  fetchPointsHistory,
  fetchPointsLedgerTotals,
  fetchReferrals,
  type PointsLedgerTotals,
} from '../services/dataService';
import {
  requestStudentQrToken,
  revokeStudentQrToken,
  type StudentQrTokenPayload,
} from '../services/studentQrService';
import { StudentQrModal } from '../components/rewards/StudentQrModal';
import { toUserFriendlyError } from '../lib/errors';
import {
  buildReferralShareUrl,
  isValidTullabProId,
} from '../lib/referralAttribution';
import { formatPurchaseTimestamp } from '../lib/purchaseNotification';
import type { PointsTransaction, ReferralRecord } from '../types';

export function RewardsPage() {
  const { t, lang, showToast } = useApp();
  const { user, profile, refreshProfile } = useAuth();

  const [transactions, setTransactions] = useState<PointsTransaction[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [ledgerTotals, setLedgerTotals] = useState<PointsLedgerTotals>({
    purchasesTotal: 0,
    referralsTotal: 0,
  });
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [applying, setApplying] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const idCopyTimerRef = useRef<number | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  // Student QR state kept strictly in memory (never stored in localStorage/sessionStorage)
  const [qrOpen, setQrOpen] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrMutating, setQrMutating] = useState<'regenerate' | 'revoke' | null>(null);
  const [qrRevoked, setQrRevoked] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrTokenData, setQrTokenData] = useState<StudentQrTokenPayload | null>(null);
  const qrInFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (idCopyTimerRef.current !== null) {
        window.clearTimeout(idCopyTimerRef.current);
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

  const userId = user?.id;

  const loadRewardsData = useCallback(
    async (opts?: { silent?: boolean }) => {
      const requestId = ++requestIdRef.current;
      if (!userId) {
        setTransactions([]);
        setReferrals([]);
        setLedgerTotals({ purchasesTotal: 0, referralsTotal: 0 });
        setLoading(false);
        return;
      }
      if (!opts?.silent) {
        setLoading(true);
      }
      try {
        const [txs, refs, totals] = await Promise.all([
          fetchPointsHistory(userId),
          fetchReferrals(userId),
          fetchPointsLedgerTotals(userId),
        ]);
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setTransactions(txs);
        setReferrals(refs);
        setLedgerTotals(totals);
      } finally {
        if (mountedRef.current && !opts?.silent && requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [userId]
  );

  useEffect(() => {
    void loadRewardsData();
  }, [loadRewardsData]);

  useEffect(() => {
    const client = supabase;
    if (!client || !userId) return;

    let debounceTimer: number | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void Promise.all([loadRewardsData({ silent: true }), refreshProfile()]);
      }, 250);
    };

    const channel = client
      .channel(`rewards-live-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'points_transactions',
          filter: `user_id=eq.${userId}`,
        },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${userId}`,
        },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      void client.removeChannel(channel);
    };
  }, [userId, loadRewardsData, refreshProfile]);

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

  const handleCopyTullabId = async () => {
    if (!isValidTullabProId(profile?.tullab_pro_id)) return;
    const validId = profile.tullab_pro_id.trim().toUpperCase();
    try {
      await navigator.clipboard.writeText(validId);
      setIdCopied(true);
      showToast(t.rewards.idCopied, 'success');
      if (idCopyTimerRef.current !== null) {
        window.clearTimeout(idCopyTimerRef.current);
      }
      idCopyTimerRef.current = window.setTimeout(() => {
        idCopyTimerRef.current = null;
        setIdCopied(false);
      }, 2000);
    } catch {
      showToast(validId, 'info');
    }
  };

  const handleShare = async () => {
    if (!profile?.referral_code) return;
    const shareUrl = buildReferralShareUrl(profile.referral_code);
    const text =
      lang === 'ar'
        ? `انضم إلى تطبيق طلاب برو باستخدام رمز الإحالة الخاص بي: ${profile.referral_code}${shareUrl ? `\n${shareUrl}` : ''}`
        : `Join TULLAB PRO using my referral code: ${profile.referral_code}${shareUrl ? `\n${shareUrl}` : ''}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: t.brand,
          text,
          ...(shareUrl ? { url: shareUrl } : {}),
        });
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
        await Promise.all([refreshProfile(), loadRewardsData({ silent: true })]);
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
        <div className="tp-hero-wallpaper rounded-3xl p-6 text-white flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="text-xs font-semibold text-white/80 block">
                {t.rewards.currentBalance}
              </span>
              <div className="text-4xl font-extrabold tabular-nums">
                {profile?.points_balance ?? 0}{' '}
                <span className="text-base font-semibold text-[#E4C981]">{t.home.pointsUnit}</span>
              </div>
            </div>
            <Award className="w-6 h-6 text-[#E4C981] shrink-0" />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-white/15">
            <div className="rounded-2xl bg-white/10 px-3 py-2">
              <div className="text-[11px] font-medium text-white/75">
                {t.rewards.purchasesTotalLabel}
              </div>
              <div className="text-base font-extrabold font-mono-tabular text-white">
                +{ledgerTotals.purchasesTotal}
              </div>
              <div className="text-[10px] text-[#E4C981] mt-0.5">
                {t.rewards.purchaseRateHint}
              </div>
            </div>
            <div className="rounded-2xl bg-white/10 px-3 py-2">
              <div className="text-[11px] font-medium text-white/75">
                {t.rewards.referralsTotalLabel}
              </div>
              <div className="text-base font-extrabold font-mono-tabular text-white">
                +{ledgerTotals.referralsTotal}
              </div>
              <div className="text-[10px] text-[#E4C981] mt-0.5">
                {t.rewards.referralRateHint}
              </div>
            </div>
          </div>

          {(() => {
            const hasValidProId = isValidTullabProId(profile?.tullab_pro_id);
            const displayId = hasValidProId
              ? profile!.tullab_pro_id!.trim().toUpperCase()
              : '—';
            return (
              <div className="rounded-2xl bg-white/10 px-3 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold text-white/75">
                      {t.rewards.myTullabProId}
                    </div>
                    <div
                      dir="ltr"
                      className="text-xs sm:text-sm font-mono-tabular font-bold text-[#E4C981] tracking-wide truncate"
                    >
                      {displayId}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!hasValidProId}
                    onClick={() => void handleCopyTullabId()}
                    className="min-h-[34px] px-2.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                  >
                    {idCopied ? (
                      <Check className="w-3.5 h-3.5 text-[#E4C981]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{t.rewards.copyId}</span>
                  </button>
                </div>
                {!hasValidProId && (
                  <p className="text-[10px] text-white/70 leading-snug">
                    {t.rewards.idUnavailable}
                  </p>
                )}
              </div>
            );
          })()}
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
              {transactions.map((tx) => {
                const isPurchase = tx.tx_type === 'purchase_reward';
                const isReferral = tx.tx_type === 'referral_bonus';
                const merchantName =
                  (typeof tx.merchant_name === 'string' && tx.merchant_name.trim()) ||
                  (tx.metadata &&
                  typeof tx.metadata.merchant_name === 'string'
                    ? tx.metadata.merchant_name.trim()
                    : '');
                const invoiceRef =
                  (typeof tx.invoice_reference === 'string' && tx.invoice_reference.trim()) ||
                  (tx.metadata &&
                  typeof tx.metadata.invoice_reference === 'string'
                    ? tx.metadata.invoice_reference.trim()
                    : '');
                const primaryLabel = isReferral
                  ? t.rewards.successfulReferralPrivacyNote
                  : isPurchase && merchantName
                    ? merchantName
                    : lang === 'ar'
                      ? tx.description_ar
                      : tx.description_en || tx.description_ar;
                const formattedTimestamp = isPurchase
                  ? formatPurchaseTimestamp(tx.created_at, lang)
                  : new Date(tx.created_at).toLocaleString(
                      lang === 'ar' ? 'ar-SY' : 'en-US',
                      { dateStyle: 'short', timeStyle: 'short' }
                    );

                return (
                  <div key={tx.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                        {primaryLabel}
                      </div>
                      <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-semibold text-[#4F2987] dark:text-[#E4C981]">
                          {t.rewards.txTypes[tx.tx_type]}
                        </span>
                        <span>·</span>
                        <span>{formattedTimestamp}</span>
                      </div>
                      {isPurchase && invoiceRef && (
                        <div className="text-[10px] text-[#6D6282] dark:text-[#ACA0C3] font-mono-tabular">
                          {t.rewards.invoiceRefLabel}:{' '}
                          <span dir="ltr" className="font-semibold text-[#1A1328] dark:text-[#F4EFFB]">
                            {invoiceRef}
                          </span>
                        </div>
                      )}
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
                );
              })}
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
