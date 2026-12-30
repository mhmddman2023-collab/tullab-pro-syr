import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Heart, RefreshCw, Tag, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { fetchFavoriteOffers, toggleFavoriteOffer } from '../services/dataService';
import { isValidSafeUrl, toUserFriendlyError } from '../lib/errors';
import { ListingDetailsView } from '../components/directory/ListingDetailsView';
import type { Offer } from '../types';

export function FavoritesPage() {
  const { t, lang, navigate, openDirectory, showToast } = useApp();
  const { user, setFavoriteOfferIds } = useAuth();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const userId = user?.id;

  const loadFavorites = useCallback(async () => {
    if (!userId) {
      setOffers([]);
      setLoadError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const rows = await fetchFavoriteOffers(userId, { throwOnError: true });
      if (mountedRef.current) setOffers(rows);
    } catch (err) {
      if (mountedRef.current) {
        console.error('[favorites-page] load failed:', err);
        setLoadError(toUserFriendlyError(err, lang));
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [userId, lang]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const handleRemove = async (offerId: string) => {
    if (!user) return;
    try {
      await toggleFavoriteOffer(user.id, offerId, true);
      setOffers((prev) => prev.filter((o) => o.id !== offerId));
      setFavoriteOfferIds((prev) => prev.filter((id) => id !== offerId));
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
        {t.favorites.title}
      </h1>

      {loading ? (
        <div className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
      ) : loadError ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#F5CBD4] dark:border-[#5C2333] text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] mx-auto flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {lang === 'ar' ? 'تعذر تحميل المفضلة حالياً' : 'Unable to load favorites right now'}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => void loadFavorites()}
            className="min-h-[42px] px-5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </button>
        </div>
      ) : offers.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] mx-auto flex items-center justify-center">
            <Heart className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.favorites.emptyTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {t.favorites.emptyDesc}
          </p>
          <button
            type="button"
            onClick={() => navigate('offers')}
            className="min-h-[44px] px-6 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            {t.favorites.browseBtn}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {offers.map((offer) => (
            <div
              key={offer.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelectedOffer(offer)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedOffer(offer);
                }
              }}
              className="tp-glass-card rounded-3xl overflow-hidden flex flex-col hover:border-[#4F2987]/50 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="h-36 bg-[#EFE9F9] dark:bg-[#241A38] flex items-center justify-center">
                {offer.image_url && isValidSafeUrl(offer.image_url) ? (
                  <img
                    src={offer.image_url}
                    alt={lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Tag className="w-8 h-8 text-[#4F2987]/40 dark:text-[#E4C981]/40" />
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                    {(lang === 'ar'
                      ? offer.business?.name_ar
                      : offer.business?.name_en || offer.business?.name_ar) ||
                      t.offers.categories[offer.category]}{' '}
                    · {offer.discount_label}
                  </div>
                  <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleRemove(offer.id);
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-[#F0CCD5] dark:border-[#5D2735] text-[#9E2242] dark:text-[#F5A8BA] hover:bg-[#FDF2F4] dark:hover:bg-[#3A1922] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.offers.removeFromFavorites}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedOffer && (
        <ListingDetailsView
          kind="offer"
          offer={selectedOffer}
          isFavorite={offers.some((o) => o.id === selectedOffer.id)}
          onToggleFavorite={(offerId) => {
            void handleRemove(offerId);
            setSelectedOffer(null);
          }}
          onOpenBusiness={(businessId, category) =>
            openDirectory({ category, selectedListingId: businessId })
          }
          onClose={() => setSelectedOffer(null)}
        />
      )}
    </div>
  );
}
