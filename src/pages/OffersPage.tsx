import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Heart,
  MapPin,
  Navigation,
  Search,
  Tag,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { fetchApprovedOffers, toggleFavoriteOffer } from '../services/dataService';
import { haversineDistanceKm, isValidSafeUrl, toUserFriendlyError } from '../lib/errors';
import type { Offer, OfferCategory } from '../types';

const CATEGORIES: Array<OfferCategory | 'all'> = [
  'all',
  'restaurants',
  'cafes',
  'bookstores',
  'stationery',
  'institutes',
  'services',
  'hotels',
];

type SortMode = 'newest' | 'featured' | 'nearest';

export function OffersPage() {
  const {
    t,
    lang,
    governorates,
    requireMember,
    showToast,
    navigate,
    offersIntent,
    clearOffersIntent,
  } = useApp();
  const { user, favoriteOfferIds, setFavoriteOfferIds } = useAuth();
  const BackIcon = ArrowRight;

  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<OfferCategory | 'all'>(
    offersIntent?.category ?? 'all'
  );
  const [governorateId, setGovernorateId] = useState<string>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const pendingOfferIdRef = useRef<string | null>(offersIntent?.selectedOfferId ?? null);

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      showToast(t.offers.locationUnavailable, 'info');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortMode('nearest');
        setLocating(false);
      },
      () => {
        setLocating(false);
        showToast(t.offers.locationDenied, 'info');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }, [showToast, t.offers.locationDenied, t.offers.locationUnavailable]);

  // Apply incoming intent from Home Screen or Assistant search cards
  useEffect(() => {
    if (!offersIntent) return;
    if (offersIntent.category) {
      setCategory(offersIntent.category);
    }
    if (typeof offersIntent.searchQuery === 'string') {
      setSearch(offersIntent.searchQuery);
    }
    if (offersIntent.focusSearch) {
      window.setTimeout(() => searchRef.current?.focus(), 120);
    }
    if (offersIntent.triggerNearMe) {
      requestLocation();
    }
    if (offersIntent.selectedOfferId) {
      pendingOfferIdRef.current = offersIntent.selectedOfferId;
    }
    clearOffersIntent();
  }, [offersIntent, clearOffersIntent, requestLocation]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchApprovedOffers({ category, governorateId })
      .then((rows) => {
        if (!active) return;
        setOffers(rows);
        if (pendingOfferIdRef.current) {
          const match = rows.find((o) => o.id === pendingOfferIdRef.current);
          if (match) {
            setSelectedOffer(match);
            pendingOfferIdRef.current = null;
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category, governorateId]);

  const handleNearMe = () => {
    if (userCoords) {
      setUserCoords(null);
      if (sortMode === 'nearest') setSortMode('newest');
      return;
    }
    requestLocation();
  };

  const filteredOffers = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = offers.map((offer) => {
      if (
        userCoords &&
        offer.business?.latitude != null &&
        offer.business?.longitude != null
      ) {
        return {
          ...offer,
          distanceKm: haversineDistanceKm(
            userCoords.lat,
            userCoords.lng,
            offer.business.latitude,
            offer.business.longitude
          ),
        };
      }
      return { ...offer, distanceKm: null };
    });

    if (q) {
      list = list.filter((o) => {
        const haystack = [
          o.title_ar,
          o.title_en,
          o.description_ar,
          o.description_en,
          o.business?.name_ar,
          o.business?.name_en,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });
    }

    if (sortMode === 'nearest' && userCoords) {
      list.sort((a, b) => {
        if (a.distanceKm != null && b.distanceKm != null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm != null) return -1;
        if (b.distanceKm != null) return 1;
        return 0;
      });
    } else if (sortMode === 'featured') {
      list.sort((a, b) => Number(b.is_featured) - Number(a.is_featured));
    }

    return list;
  }, [offers, search, userCoords, sortMode]);

  const handleToggleFavorite = async (offerId: string) => {
    requireMember(async () => {
      if (!user) return;
      const isFav = favoriteOfferIds.includes(offerId);
      try {
        const nowFav = await toggleFavoriteOffer(user.id, offerId, isFav);
        setFavoriteOfferIds((prev) =>
          nowFav ? Array.from(new Set([...prev, offerId])) : prev.filter((id) => id !== offerId)
        );
      } catch (err) {
        showToast(toUserFriendlyError(err, lang), 'error');
      }
    });
  };

  const activeCategoryTitle =
    category === 'all' ? t.offers.title : t.offers.categories[category];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header with Back Navigation */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => navigate('home')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer min-h-[34px]"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t.common.back}</span>
        </button>
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {activeCategoryTitle}
        </h1>
        <p className="text-sm text-[#5C5172] dark:text-[#B8AECB]">{t.offers.subtitle}</p>
      </div>

      {/* Independent Category Search & Filters */}
      <div className="bg-white dark:bg-[#191327] rounded-3xl p-4 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3 shadow-sm">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6D6282] dark:text-[#ACA0C3] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchRef}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.offers.searchPlaceholder}
              className="w-full min-h-[44px] ps-10 pe-4 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
            />
          </div>

          <div className="grid grid-cols-2 md:flex gap-2.5">
            <select
              value={governorateId}
              onChange={(e) => setGovernorateId(e.target.value)}
              aria-label={t.offers.allGovernorates}
              className="min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
            >
              <option value="all">{t.offers.allGovernorates}</option>
              {governorates.map((g) => (
                <option key={g.id} value={g.id}>
                  {lang === 'ar' ? g.name_ar : g.name_en}
                </option>
              ))}
            </select>

            <select
              value={sortMode}
              onChange={(e) => {
                const next = e.target.value as SortMode;
                if (next === 'nearest' && !userCoords) {
                  requestLocation();
                } else {
                  setSortMode(next);
                }
              }}
              aria-label={t.offers.sortLabel}
              className="min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
            >
              <option value="newest">{t.offers.sortNewest}</option>
              <option value="featured">{t.offers.sortFeatured}</option>
              <option value="nearest">{t.offers.sortNearest}</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleNearMe}
            disabled={locating}
            className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60 ${
              userCoords
                ? 'bg-[#4F2987] text-white'
                : 'bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] hover:bg-[#E7DDF7] dark:hover:bg-[#32254E]'
            }`}
          >
            <Navigation className="w-4 h-4" />
            <span>{userCoords ? t.offers.nearMeActive : t.offers.nearMe}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#4F2987] text-white'
                    : 'bg-[#F6F3FA] dark:bg-[#211834] text-[#4E4364] dark:text-[#C5BCD9] hover:bg-[#EAE2F7] dark:hover:bg-[#2D2146]'
                }`}
              >
                {cat === 'all' ? t.offers.allCategories : t.offers.categories[cat]}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => navigate('universities')}
            className="min-h-[38px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors bg-[#F6F3FA] dark:bg-[#211834] text-[#4E4364] dark:text-[#C5BCD9] hover:bg-[#EAE2F7] dark:hover:bg-[#2D2146]"
          >
            {t.offers.universitiesCategory}
          </button>
        </div>
      </div>

      {/* Offers Grid / Empty State */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse"
            />
          ))}
        </div>
      ) : filteredOffers.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] mx-auto flex items-center justify-center">
            <Tag className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {offers.length === 0 ? t.offers.emptyVerified : t.offers.noSearchResults}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto leading-relaxed">
            {t.offers.emptyDesc}
          </p>
          {(search || category !== 'all' || governorateId !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategory('all');
                setGovernorateId('all');
              }}
              className="min-h-[42px] px-5 rounded-xl border border-[#4F2987] dark:border-[#D4B46A] text-[#4F2987] dark:text-[#E4C981] text-xs font-semibold cursor-pointer"
            >
              {t.offers.clearFilters}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredOffers.map((offer) => {
            const isFav = favoriteOfferIds.includes(offer.id);
            const imgSrc =
              (offer.image_url && isValidSafeUrl(offer.image_url) && offer.image_url) ||
              (offer.business?.logo_url &&
                isValidSafeUrl(offer.business.logo_url) &&
                offer.business.logo_url) ||
              null;
            return (
              <div
                key={offer.id}
                className="bg-white dark:bg-[#191327] rounded-3xl overflow-hidden border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => setSelectedOffer(offer)}
                  className="h-40 w-full bg-[#EFE9F9] dark:bg-[#241A38] relative flex items-center justify-center cursor-pointer"
                >
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Tag className="w-9 h-9 text-[#4F2987]/40 dark:text-[#E4C981]/40" />
                  )}
                </button>

                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                        {offer.business?.name_ar || t.offers.categories[offer.category]} ·{' '}
                        <span className="font-bold text-[#4F2987] dark:text-[#E4C981]">
                          {offer.discount_label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(offer.id)}
                        aria-label={isFav ? t.offers.removeFromFavorites : t.offers.saveToFavorites}
                        className={`min-w-[36px] min-h-[36px] -mt-1 -me-1 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                          isFav
                            ? 'text-[#B91C47] bg-[#FDF2F4] dark:bg-[#3A1922]'
                            : 'text-[#6D6282] hover:bg-[#F3EEFB] dark:hover:bg-[#271D3D]'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOffer(offer)}
                      className="text-start text-base font-bold text-[#1A1328] dark:text-[#F4EFFB] hover:text-[#4F2987] dark:hover:text-[#E4C981] cursor-pointer"
                    >
                      {lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                    </button>
                    <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] line-clamp-2 leading-relaxed">
                      {lang === 'ar'
                        ? offer.description_ar
                        : offer.description_en || offer.description_ar}
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[#6D6282] dark:text-[#ACA0C3] pt-2 border-t border-[#F0ECF7] dark:border-[#281F3D]">
                    <span className="truncate">
                      {offer.governorate
                        ? lang === 'ar'
                          ? offer.governorate.name_ar
                          : offer.governorate.name_en
                        : t.offers.categories[offer.category]}
                    </span>
                    {offer.distanceKm != null && (
                      <span className="font-mono-tabular whitespace-nowrap">
                        {offer.distanceKm.toFixed(1)} {t.offers.awayKm}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Offer Details Modal */}
      {selectedOffer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#140B24]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setSelectedOffer(null)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto bg-white dark:bg-[#191327] rounded-t-3xl sm:rounded-3xl border border-[#E7E2F1] dark:border-[#2C2244] animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-44 bg-[#EFE9F9] dark:bg-[#241A38] relative flex items-center justify-center">
              {selectedOffer.image_url && isValidSafeUrl(selectedOffer.image_url) ? (
                <img
                  src={selectedOffer.image_url}
                  alt={selectedOffer.title_ar}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Tag className="w-12 h-12 text-[#4F2987]/40 dark:text-[#E4C981]/40" />
              )}
              <button
                type="button"
                onClick={() => setSelectedOffer(null)}
                aria-label={t.common.close}
                className="absolute top-3 end-3 w-10 h-10 rounded-full bg-white/90 text-[#1A1328] flex items-center justify-center shadow cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[#4F2987] dark:text-[#E4C981]">
                  {selectedOffer.business?.name_ar || t.offers.categories[selectedOffer.category]} ·{' '}
                  {selectedOffer.discount_label}
                </div>
                <h2 className="text-xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                  {lang === 'ar'
                    ? selectedOffer.title_ar
                    : selectedOffer.title_en || selectedOffer.title_ar}
                </h2>
              </div>

              <p className="text-sm text-[#4E4364] dark:text-[#C5BCD9] leading-relaxed">
                {lang === 'ar'
                  ? selectedOffer.description_ar
                  : selectedOffer.description_en || selectedOffer.description_ar}
              </p>

              <div className="space-y-2.5 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040] text-sm">
                <div>
                  <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {t.offers.howToRedeem}
                  </div>
                  <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] mt-0.5 leading-relaxed">
                    {lang === 'ar'
                      ? selectedOffer.how_to_redeem_ar
                      : selectedOffer.how_to_redeem_en || selectedOffer.how_to_redeem_ar}
                  </p>
                </div>

                {(selectedOffer.address_ar || selectedOffer.business?.address_ar) && (
                  <div className="flex items-start gap-2 text-xs text-[#5C5172] dark:text-[#B8AECB]">
                    <MapPin className="w-4 h-4 shrink-0 text-[#4F2987] dark:text-[#E4C981] mt-0.5" />
                    <span>{selectedOffer.address_ar || selectedOffer.business?.address_ar}</span>
                  </div>
                )}

                {(selectedOffer.starts_at || selectedOffer.ends_at) && (
                  <div className="flex items-center gap-2 text-xs text-[#5C5172] dark:text-[#B8AECB]">
                    <Calendar className="w-4 h-4 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
                    <span>
                      {selectedOffer.starts_at
                        ? `${t.offers.startsAt}: ${new Date(
                            selectedOffer.starts_at
                          ).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}`
                        : ''}
                      {selectedOffer.starts_at && selectedOffer.ends_at ? ' · ' : ''}
                      {selectedOffer.ends_at
                        ? `${t.offers.endsAt}: ${new Date(
                            selectedOffer.ends_at
                          ).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}`
                        : ''}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleToggleFavorite(selectedOffer.id)}
                className="w-full min-h-[48px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Heart
                  className={`w-4 h-4 ${
                    favoriteOfferIds.includes(selectedOffer.id) ? 'fill-current' : ''
                  }`}
                />
                <span>
                  {favoriteOfferIds.includes(selectedOffer.id)
                    ? t.offers.removeFromFavorites
                    : t.offers.saveToFavorites}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
