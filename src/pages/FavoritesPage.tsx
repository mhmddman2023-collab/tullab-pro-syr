import { useEffect, useState } from 'react';
import { Heart, Tag, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { fetchFavoriteOffers, toggleFavoriteOffer } from '../services/dataService';
import { isValidSafeUrl, toUserFriendlyError } from '../lib/errors';
import type { Offer } from '../types';

export function FavoritesPage() {
  const { t, lang, navigate, showToast } = useApp();
  const { user, setFavoriteOfferIds } = useAuth();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchFavoriteOffers(user.id)
      .then((rows) => {
        if (active) setOffers(rows);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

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
              className="bg-white dark:bg-[#191327] rounded-3xl overflow-hidden border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col"
            >
              <div className="h-36 bg-[#EFE9F9] dark:bg-[#241A38] flex items-center justify-center">
                {offer.image_url && isValidSafeUrl(offer.image_url) ? (
                  <img
                    src={offer.image_url}
                    alt={offer.title_ar}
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
                    {offer.business?.name_ar || t.offers.categories[offer.category]} · {offer.discount_label}
                  </div>
                  <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(offer.id)}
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
    </div>
  );
}
