import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  fetchBusinessById,
  fetchNotifications,
  fetchOfferById,
  markNotificationAsRead,
} from '../services/dataService';
import {
  extractNotificationExternalMapUrl,
  formatExternalMapUrlForDevice,
  resolveNotificationDestination,
} from '../lib/notificationDestination';
import {
  extractPurchaseNotificationDetails,
  formatPurchaseTimestamp,
  formatSypAmount,
} from '../lib/purchaseNotification';
import { toUserFriendlyError } from '../lib/errors';
import { ListingDetailsView } from '../components/directory/ListingDetailsView';
import { PurchaseDetailsModal } from '../components/notifications/PurchaseDetailsModal';
import type {
  DirectoryListing,
  NotificationRecord,
  Offer,
  University,
} from '../types';

export function NotificationsPage() {
  const {
    t,
    lang,
    navigate,
    openDirectory,
    universities,
    governorates,
    faculties,
    showToast,
    decrementUnreadNotifications,
    refreshUnreadNotifications,
  } = useApp();
  const { user, isVerifiedMember } = useAuth();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [activeBusiness, setActiveBusiness] = useState<DirectoryListing | null>(null);
  const [activeOffer, setActiveOffer] = useState<Offer | null>(null);
  const [activeUniversity, setActiveUniversity] = useState<University | null>(null);
  const [activePurchase, setActivePurchase] = useState<{
    notification: NotificationRecord;
    details: NonNullable<ReturnType<typeof extractPurchaseNotificationDetails>>;
  } | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const userId = user?.id;
  const notifRequestIdRef = useRef(0);
  const itemsCountRef = useRef(0);

  useEffect(() => {
    itemsCountRef.current = items.length;
  }, [items.length]);

  const loadNotifications = useCallback(
    async (opts?: { silent?: boolean }) => {
      const requestId = ++notifRequestIdRef.current;
      if (!opts?.silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const rows = await fetchNotifications(
          isVerifiedMember && userId ? userId : undefined,
          { throwOnError: true }
        );
        if (!mountedRef.current || requestId !== notifRequestIdRef.current) return;
        if (opts?.silent && rows.length === 0 && itemsCountRef.current > 0) {
          console.warn('[notifications-page] silent refresh returned empty; preserving previous items');
          setLoadError(toUserFriendlyError(new Error('EMPTY_REFRESH_RESULT'), lang));
          return;
        }
        setItems(rows);
        setLoadError(null);
        void refreshUnreadNotifications();
      } catch (err) {
        if (mountedRef.current && requestId === notifRequestIdRef.current) {
          console.error('[notifications-page] load failed:', err);
          setLoadError(toUserFriendlyError(err, lang));
        }
      } finally {
        if (mountedRef.current && !opts?.silent && requestId === notifRequestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [userId, isVerifiedMember, lang, refreshUnreadNotifications]
  );

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let debounceTimer: number | null = null;
    const handleChange = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void loadNotifications({ silent: true });
      }, 250);
    };

    const channel = client
      .channel('notifications-page-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, handleChange)
      .subscribe();

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      void client.removeChannel(channel);
    };
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    if (!user) return;
    const target = items.find((n) => n.id === id);
    if (!target || target.is_read || !target.user_id) return;
    try {
      await markNotificationAsRead(id, user.id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      decrementUnreadNotifications();
      void refreshUnreadNotifications();
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    }
  };

  const handleOpenDestination = async (n: NotificationRecord) => {
    const destination = resolveNotificationDestination(n);
    if (!destination) {
      showToast(t.notifications.destinationUnavailable, 'error');
      return;
    }

    if (destination.kind === 'route') {
      navigate(destination.route);
      return;
    }

    if (destination.kind === 'external_map') {
      const targetUrl = formatExternalMapUrlForDevice(destination.mapUrl);
      if (targetUrl) {
        const link = document.createElement('a');
        link.href = targetUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        showToast(t.notifications.destinationUnavailable, 'error');
      }
      return;
    }

    setOpeningId(n.id);
    try {
      if (destination.kind === 'business') {
        const business = await fetchBusinessById(destination.businessId);
        if (!mountedRef.current) return;
        if (!business) {
          showToast(t.notifications.destinationUnavailable, 'error');
          return;
        }
        setActiveBusiness(business);
        if (!n.is_read && n.user_id && user) {
          void handleMarkRead(n.id);
        }
        return;
      }

      if (destination.kind === 'offer') {
        const offer = await fetchOfferById(destination.offerId);
        if (!mountedRef.current) return;
        if (!offer) {
          showToast(t.notifications.destinationUnavailable, 'error');
          return;
        }
        setActiveOffer(offer);
        if (!n.is_read && n.user_id && user) {
          void handleMarkRead(n.id);
        }
        return;
      }

      if (destination.kind === 'university') {
        const uni = universities.find((u) => u.id === destination.universityId);
        if (!uni) {
          showToast(t.notifications.destinationUnavailable, 'error');
          return;
        }
        setActiveUniversity(uni);
        if (!n.is_read && n.user_id && user) {
          void handleMarkRead(n.id);
        }
      }
    } catch {
      if (mountedRef.current) {
        showToast(t.notifications.destinationUnavailable, 'error');
      }
    } finally {
      if (mountedRef.current) setOpeningId(null);
    }
  };

  const getTypeLabel = (type: string): string => {
    const map = t.notifications.types as Record<string, string>;
    return map[type] ?? (lang === 'ar' ? 'إشعار' : 'Alert');
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
        {t.notifications.title}
      </h1>

      {loadError && items.length > 0 && (
        <div className="rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#5C2333] p-3.5 flex items-center justify-between gap-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadNotifications()}
            className="font-bold underline shrink-0 cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
      ) : loadError && items.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#F5CBD4] dark:border-[#5C2333] text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] mx-auto flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {lang === 'ar' ? 'تعذر تحميل الإشعارات حالياً' : 'Unable to load notifications right now'}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => void loadNotifications()}
            className="min-h-[42px] px-5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] mx-auto flex items-center justify-center">
            <Bell className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.notifications.emptyTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {t.notifications.emptyDesc}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => {
            const destination = resolveNotificationDestination(n);
            const externalMapUrl = extractNotificationExternalMapUrl(n);
            const deviceMapUrl = externalMapUrl
              ? formatExternalMapUrlForDevice(externalMapUrl)
              : null;
            const isOpeningThis = openingId === n.id;
            const purchaseDetails = extractPurchaseNotificationDetails(n);
            const displayTimestamp = purchaseDetails
              ? formatPurchaseTimestamp(
                  purchaseDetails.purchasedAt || n.created_at,
                  lang
                )
              : new Date(n.created_at).toLocaleString(
                  lang === 'ar' ? 'ar-SY' : 'en-US',
                  { dateStyle: 'short', timeStyle: 'short' }
                );

            return (
              <div
                key={n.id}
                className={`rounded-3xl p-5 border space-y-3 ${
                  n.is_read
                    ? 'bg-white dark:bg-[#191327] border-[#E7E2F1] dark:border-[#2C2244]'
                    : 'bg-[#F6F2FC] dark:bg-[#231B36] border-[#CFC0EA] dark:border-[#3E3060]'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[#4F2987] dark:text-[#E4C981]">
                      {getTypeLabel(n.notification_type)} · {displayTimestamp}
                    </div>
                    <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                      {lang === 'ar' ? n.title_ar : n.title_en || n.title_ar}
                    </h2>
                    <p className="text-xs text-[#5C5172] dark:text-[#C5BCD9] leading-relaxed whitespace-pre-line">
                      {lang === 'ar' ? n.body_ar : n.body_en || n.body_ar}
                    </p>
                  </div>
                  {!n.is_read && n.user_id && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id)}
                      className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#171124] border border-[#DDD5EC] dark:border-[#34284E] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.notifications.markRead}</span>
                    </button>
                  )}
                </div>

                {purchaseDetails && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivePurchase({ notification: n, details: purchaseDetails });
                      if (!n.is_read && n.user_id && user) {
                        void handleMarkRead(n.id);
                      }
                    }}
                    className="w-full text-start rounded-2xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/50 p-3.5 space-y-2 transition-colors cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#ECE7F4] dark:border-[#2C2244]">
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                          {purchaseDetails.merchantName}
                        </div>
                        {displayTimestamp && (
                          <div className="text-[10px] text-[#6D6282] dark:text-[#ACA0C3]">
                            {displayTimestamp}
                          </div>
                        )}
                      </div>
                      <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3]">
                        {t.notifications.invoiceRefLabel}:{' '}
                        <span
                          dir="ltr"
                          className="font-mono-tabular font-semibold text-[#1A1328] dark:text-[#F4EFFB]"
                        >
                          {purchaseDetails.invoiceReference}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      {purchaseDetails.originalAmount !== null && (
                        <div>
                          <div className="text-[10px] text-[#6D6282] dark:text-[#ACA0C3]">
                            {t.notifications.originalAmountLabel}
                          </div>
                          <div
                            dir="ltr"
                            className="font-mono-tabular font-semibold text-[#1A1328] dark:text-[#F4EFFB]"
                          >
                            {formatSypAmount(purchaseDetails.originalAmount, lang)}
                          </div>
                        </div>
                      )}
                      {purchaseDetails.discountAmount !== null && (
                        <div>
                          <div className="text-[10px] text-[#6D6282] dark:text-[#ACA0C3]">
                            {t.notifications.discountAmountLabel}
                          </div>
                          <div
                            dir="ltr"
                            className="font-mono-tabular font-semibold text-[#1F6A41] dark:text-[#8BE0B0]"
                          >
                            {formatSypAmount(purchaseDetails.discountAmount, lang)}
                          </div>
                        </div>
                      )}
                      {purchaseDetails.finalAmount !== null && (
                        <div>
                          <div className="text-[10px] text-[#6D6282] dark:text-[#ACA0C3]">
                            {t.notifications.finalAmountLabel}
                          </div>
                          <div
                            dir="ltr"
                            className="font-mono-tabular font-bold text-[#3D1F69] dark:text-[#E4C981]"
                          >
                            {formatSypAmount(purchaseDetails.finalAmount, lang)}
                          </div>
                        </div>
                      )}
                      {purchaseDetails.pointsAwarded !== null && (
                        <div>
                          <div className="text-[10px] text-[#6D6282] dark:text-[#ACA0C3]">
                            {t.notifications.pointsEarnedLabel}
                          </div>
                          <div
                            dir="ltr"
                            className="font-mono-tabular font-bold text-[#1F6A41] dark:text-[#8BE0B0]"
                          >
                            +{purchaseDetails.pointsAwarded}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="text-[11px] font-semibold text-[#4F2987] dark:text-[#E4C981] pt-1">
                      {lang === 'ar' ? 'اضغط لعرض تفاصيل الفاتورة كاملة' : 'Tap to view full purchase details'}
                    </div>
                  </button>
                )}

                {/* Action buttons: rendered ONLY when a valid structured destination exists */}
                {(destination || deviceMapUrl) && (() => {
                  const notifType = String(n.notification_type || '').toLowerCase();
                  const isPromoOrBusinessOffer =
                    notifType === 'ad' ||
                    notifType === 'advertisement' ||
                    notifType === 'promotion' ||
                    notifType === 'promo' ||
                    notifType === 'offer' ||
                    destination?.kind === 'business' ||
                    destination?.kind === 'offer';
                  const ctaLabel = isPromoOrBusinessOffer
                    ? t.notifications.goToOffer
                    : t.notifications.goToLocation;

                  return (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECE7F4] dark:border-[#2C2244]">
                      {destination && destination.kind !== 'external_map' && (
                        <button
                          type="button"
                          disabled={isOpeningThis}
                          onClick={() => void handleOpenDestination(n)}
                          className="min-h-[40px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                        >
                          {isOpeningThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          ) : (
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {isOpeningThis ? t.notifications.loadingDestination : ctaLabel}
                          </span>
                        </button>
                      )}

                      {deviceMapUrl && (
                        <a
                          href={deviceMapUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                            destination && destination.kind !== 'external_map'
                              ? 'tp-glass-btn hover:border-[#4F2987] text-[#3D1F69] dark:text-[#E4C981]'
                              : 'bg-[#4F2987] hover:bg-[#3D1F69] text-white shadow-sm'
                          }`}
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {destination && destination.kind !== 'external_map'
                              ? t.notifications.openExternalMap
                              : ctaLabel}
                          </span>
                        </a>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}

      {activeBusiness && (
        <ListingDetailsView
          kind="business"
          listing={activeBusiness}
          categoryLabel={
            (t.directory.categories as Record<string, string>)[activeBusiness.category] ??
            t.nav.directory
          }
          onClose={() => setActiveBusiness(null)}
        />
      )}

      {activeOffer && (
        <ListingDetailsView
          kind="offer"
          offer={activeOffer}
          onOpenBusiness={(businessId, category) => {
            setActiveOffer(null);
            openDirectory({ category, selectedListingId: businessId });
          }}
          onClose={() => setActiveOffer(null)}
        />
      )}

      {activeUniversity && (
        <ListingDetailsView
          kind="university"
          university={activeUniversity}
          governorateName={(() => {
            if (activeUniversity.is_virtual) {
              return lang === 'ar' ? 'تعليم عن بُعد' : 'Online';
            }
            const g = governorates.find((gov) => gov.id === activeUniversity.governorate_id);
            return g ? (lang === 'ar' ? g.name_ar : g.name_en) : '';
          })()}
          typeLabel={t.universities.types[activeUniversity.institution_type]}
          faculties={faculties.filter((f) => f.university_id === activeUniversity.id)}
          onClose={() => setActiveUniversity(null)}
        />
      )}

      <PurchaseDetailsModal
        notification={activePurchase?.notification ?? null}
        details={activePurchase?.details ?? null}
        onClose={() => setActivePurchase(null)}
      />
    </div>
  );
}
