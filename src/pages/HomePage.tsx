import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Coffee,
  Compass,
  GraduationCap,
  Heart,
  Hotel,
  LayoutGrid,
  MapPin,
  Newspaper,
  PenTool,
  Search,
  Tag,
  Utensils,
  X,
  ArrowLeft,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  fetchApprovedOffers,
  fetchPublishedNews,
  toggleFavoriteOffer,
} from '../services/dataService';
import { isValidSafeUrl, toUserFriendlyError } from '../lib/errors';
import { AiRobotIcon } from '../components/AiRobotIcon';
import type { NewsItem, Offer, OfferCategory } from '../types';

type HomeCategoryId = OfferCategory | 'all' | 'universities';

export function HomePage() {
  const { t, lang, navigate, openOffers, requireMember, showToast } = useApp();
  const { user, favoriteOfferIds, setFavoriteOfferIds } = useAuth();

  const [featuredOffers, setFeaturedOffers] = useState<Offer[]>([]);
  const [latestNews, setLatestNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<HomeCategoryId>('all');
  const [activeNews, setActiveNews] = useState<NewsItem | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);

  const ArrowIcon = ArrowLeft;

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchApprovedOffers({ featuredOnly: true }),
      fetchPublishedNews('all', 6),
    ])
      .then(([offers, news]) => {
        if (!active) return;
        setFeaturedOffers(offers);
        setLatestNews(news);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Exact required category order:
  // 1. All  2. Restaurants  3. Cafés  4. Bookstores
  // 5. Stationery  6. Educational Institutes  7. Student Services  8. Universities
  const categories: Array<{
    id: HomeCategoryId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'all', label: t.offers.allCategories, icon: LayoutGrid },
    { id: 'restaurants', label: t.offers.categories.restaurants, icon: Utensils },
    { id: 'cafes', label: t.offers.categories.cafes, icon: Coffee },
    { id: 'bookstores', label: t.offers.categories.bookstores, icon: BookOpen },
    { id: 'stationery', label: t.offers.categories.stationery, icon: PenTool },
    { id: 'institutes', label: t.offers.categories.institutes, icon: Building2 },
    { id: 'services', label: t.offers.categories.services, icon: Briefcase },
    { id: 'hotels', label: t.offers.categories.hotels, icon: Hotel },
    { id: 'universities', label: t.offers.universitiesCategory, icon: GraduationCap },
  ];

  const handleCategoryClick = (id: HomeCategoryId) => {
    setSelectedCategory(id);
    if (id === 'universities') {
      navigate('universities');
    } else {
      openOffers({ category: id, fromHomeCategory: true });
    }
  };

  const handleToggleFavorite = async (e: React.MouseEvent, offerId: string) => {
    e.stopPropagation();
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

  return (
    <div className="space-y-6 sm:space-y-7 animate-fade-up">
      {/* A. LATEST NEWS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg sm:text-xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.home.latestNews}
          </h1>
          <button
            type="button"
            onClick={() => navigate('news')}
            className="text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer min-h-[36px] px-1 whitespace-nowrap"
          >
            {t.home.viewAll}
          </button>
        </div>

        {loading ? (
          <div className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
        ) : latestNews.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {latestNews.slice(0, 3).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNews(item)}
                className="text-start rounded-3xl overflow-hidden bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/50 transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col shadow-sm"
              >
                <div className="h-36 w-full tp-hero-wallpaper relative flex items-end p-4">
                  {item.cover_image_url && isValidSafeUrl(item.cover_image_url) && (
                    <img
                      src={item.cover_image_url}
                      alt={lang === 'ar' ? item.title_ar : item.title_en || item.title_ar}
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1A0E30]/90 via-[#1A0E30]/35 to-transparent" />
                  <h2 className="relative text-sm font-bold text-white line-clamp-2 leading-snug">
                    {lang === 'ar' ? item.title_ar : item.title_en || item.title_ar}
                  </h2>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                  <p className="text-xs text-[#5C5172] dark:text-[#BCB2D0] line-clamp-2 leading-relaxed">
                    {lang === 'ar'
                      ? item.summary_ar || item.content_ar
                      : item.summary_en || item.summary_ar || item.content_ar}
                  </p>
                  <div className="text-[11px] text-[#6D6282] dark:text-[#A497BC]">
                    {t.news.categories[item.category]}
                    {item.published_at
                      ? ` · ${new Date(item.published_at).toLocaleDateString(
                          lang === 'ar' ? 'ar-SY' : 'en-US'
                        )}`
                      : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="rounded-3xl tp-hero-wallpaper text-white p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-md">
            <div className="flex items-start gap-4 max-w-xl">
              <div className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Newspaper className="w-6 h-6 text-[#E4C981]" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white mb-1">{t.home.noNewsTitle}</h2>
                <p className="text-xs sm:text-sm text-white/80 leading-relaxed">
                  {t.home.noNewsDesc}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('news')}
              className="min-h-[42px] px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-semibold text-white whitespace-nowrap cursor-pointer transition-colors"
            >
              {t.home.viewAll}
            </button>
          </div>
        )}
      </section>

      {/* B. OFFERS SEARCH, NEAR ME & UNIFIED STUDENT DIRECTORY (One Row Side by Side) */}
      <section className="grid grid-cols-3 gap-2 sm:gap-3 lg:gap-4">
        <button
          type="button"
          onClick={() => openOffers({ category: 'all', focusSearch: true, fromHomeCategory: true })}
          className="group min-h-[82px] sm:min-h-[84px] rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 lg:p-5 bg-gradient-to-br from-[#5B2EA6] via-[#4F2987] to-[#341A5E] text-white shadow-[0_8px_22px_rgba(79,41,135,0.22)] hover:shadow-[0_10px_28px_rgba(79,41,135,0.32)] transition-all active:scale-[0.99] flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-3 lg:gap-4 text-center sm:text-start cursor-pointer min-w-0"
        >
          <div className="w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 rounded-xl sm:rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0 group-hover:bg-white/20 transition-colors">
            <Search className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-[#F0DA98]" />
          </div>
          <div className="min-w-0 w-full sm:w-auto">
            <div className="text-[11px] sm:text-xs lg:text-sm font-extrabold leading-tight line-clamp-2 sm:truncate">
              {t.offers.searchOffersBtn}
            </div>
            <div className="text-[11px] text-white/75 truncate mt-0.5 hidden md:block">
              {t.offers.searchOffersSub}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => openOffers({ category: 'all', triggerNearMe: true, fromHomeCategory: true })}
          className="group min-h-[82px] sm:min-h-[84px] rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 lg:p-5 bg-gradient-to-br from-[#3D1F69] via-[#4F2987] to-[#6A3BB5] text-white shadow-[0_8px_22px_rgba(61,31,105,0.22)] hover:shadow-[0_10px_28px_rgba(61,31,105,0.32)] transition-all active:scale-[0.99] flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-3 lg:gap-4 text-center sm:text-start cursor-pointer min-w-0"
        >
          <div className="w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 rounded-xl sm:rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0 group-hover:bg-white/20 transition-colors">
            <MapPin className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-[#F0DA98]" />
          </div>
          <div className="min-w-0 w-full sm:w-auto">
            <div className="text-[11px] sm:text-xs lg:text-sm font-extrabold leading-tight line-clamp-2 sm:truncate">
              {t.offers.nearMeBtn}
            </div>
            <div className="text-[11px] text-white/75 truncate mt-0.5 hidden md:block">
              {t.offers.nearMeSub}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('directory')}
          className="group min-h-[82px] sm:min-h-[84px] rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 lg:p-5 bg-gradient-to-br from-[#4F2987] via-[#5C329A] to-[#341A5E] text-white shadow-[0_8px_22px_rgba(79,41,135,0.22)] hover:shadow-[0_10px_28px_rgba(79,41,135,0.32)] transition-all active:scale-[0.99] flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1.5 sm:gap-3 lg:gap-4 text-center sm:text-start cursor-pointer min-w-0"
        >
          <div className="w-9 h-9 sm:w-11 sm:h-11 lg:w-12 lg:h-12 rounded-xl sm:rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0 group-hover:bg-white/20 transition-colors">
            <Compass className="w-4 h-4 sm:w-5 sm:h-5 lg:w-6 lg:h-6 text-[#F0DA98]" />
          </div>
          <div className="min-w-0 w-full sm:w-auto">
            <div className="text-[11px] sm:text-xs lg:text-sm font-extrabold leading-tight line-clamp-2 sm:truncate">
              {t.nav.directory}
            </div>
            <div className="text-[11px] text-white/75 truncate mt-0.5 hidden md:block">
              {t.directory.homeBtnSub}
            </div>
          </div>
        </button>
      </section>

      {/* C. OFFER CATEGORIES (Horizontally scrollable in exact specified order) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.offers.categoriesTitle}
          </h2>
        </div>

        <div className="flex items-stretch gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
          {categories.map(({ id, label, icon: Icon }) => {
            const active = selectedCategory === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleCategoryClick(id)}
                className={`min-w-[92px] sm:min-w-[106px] px-3 py-3 rounded-2xl border flex flex-col items-center justify-center gap-2 shrink-0 transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-gradient-to-b from-[#4F2987] to-[#341A5E] text-white border-[#4F2987] shadow-[0_6px_16px_rgba(79,41,135,0.22)]'
                    : 'bg-white dark:bg-[#191327] text-[#352B49] dark:text-[#DFD8EB] border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/60'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    active
                      ? 'bg-white/15 text-[#F0DA98]'
                      : 'bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-bold whitespace-nowrap leading-tight">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* D. FEATURED OFFERS */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.home.featuredOffers}
          </h2>
          <button
            type="button"
            onClick={() => openOffers({ category: 'all' })}
            className="text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer min-h-[36px] px-1 whitespace-nowrap"
          >
            {t.home.viewAll}
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse"
              />
            ))}
          </div>
        ) : featuredOffers.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {featuredOffers.map((offer) => {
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
                  onClick={() => setSelectedOffer(offer)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedOffer(offer)}
                  className="text-start bg-white dark:bg-[#191327] rounded-3xl overflow-hidden border border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/50 transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col shadow-sm"
                >
                  <div className="h-36 bg-[#EFE9F9] dark:bg-[#241A38] relative flex items-center justify-center">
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
                    <button
                      type="button"
                      onClick={(e) => handleToggleFavorite(e, offer.id)}
                      aria-label={isFav ? t.offers.removeFromFavorites : t.offers.saveToFavorites}
                      className={`absolute top-3 end-3 w-9 h-9 rounded-full flex items-center justify-center shadow backdrop-blur-sm transition-colors cursor-pointer ${
                        isFav
                          ? 'bg-[#FDF2F4] text-[#B91C47]'
                          : 'bg-white/90 text-[#4E4364] hover:text-[#4F2987]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                        {offer.business?.name_ar || t.offers.categories[offer.category]} ·{' '}
                        <span className="font-bold text-[#4F2987] dark:text-[#E4C981]">
                          {offer.discount_label}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] line-clamp-1">
                        {lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                      </h3>
                    </div>
                    {offer.governorate && (
                      <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3] inline-flex items-center gap-1 pt-2 border-t border-[#F0ECF7] dark:border-[#281F3D]">
                        <MapPin className="w-3.5 h-3.5 text-[#4F2987] dark:text-[#E4C981]" />
                        <span>
                          {lang === 'ar' ? offer.governorate.name_ar : offer.governorate.name_en}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm">
            <div className="flex items-start gap-4 mb-5">
              <div className="w-12 h-12 rounded-2xl bg-[#F4EFFB] dark:bg-[#281E3E] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                <Tag className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {t.home.noOffersTitle}
                </h3>
                <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1 leading-relaxed">
                  {t.home.noOffersDesc}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openOffers({ category: 'all' })}
              className="w-full min-h-[46px] rounded-xl border border-[#4F2987] dark:border-[#D4B46A] text-[#4F2987] dark:text-[#E4C981] hover:bg-[#F6F2FC] dark:hover:bg-[#261D3A] text-sm font-semibold transition-colors cursor-pointer"
            >
              {t.home.browseOffers}
            </button>
          </div>
        )}
      </section>

      {/* AI Study Assistant Signature Banner */}
      <section className="tp-hero-wallpaper rounded-3xl p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-5 shadow-md">
        <div className="flex items-center gap-4 max-w-2xl">
          <div className="w-16 h-16 rounded-full bg-white/10 border border-[#E4C981]/50 flex items-center justify-center shrink-0">
            <AiRobotIcon size={46} />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-white mb-1">
              {t.home.studyBannerTitle}
            </h2>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
              {t.home.studyBannerDesc}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('study')}
          className="min-h-[46px] px-6 rounded-xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] font-bold text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors shrink-0"
        >
          <span>{t.home.openAssistant}</span>
          <ArrowIcon className="w-4 h-4" />
        </button>
      </section>

      {/* News Article Details Modal */}
      {activeNews && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#140B24]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setActiveNews(null)}
        >
          <div
            className="w-full sm:max-w-xl max-h-[85vh] overflow-y-auto bg-white dark:bg-[#191327] rounded-t-3xl sm:rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] animate-sheet-up space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] mb-1">
                  {t.news.categories[activeNews.category]}
                  {activeNews.published_at
                    ? ` · ${new Date(activeNews.published_at).toLocaleDateString(
                        lang === 'ar' ? 'ar-SY' : 'en-US'
                      )}`
                    : ''}
                </div>
                <h2 className="text-xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                  {lang === 'ar'
                    ? activeNews.title_ar
                    : activeNews.title_en || activeNews.title_ar}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveNews(null)}
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[#F3EEFB] dark:hover:bg-[#271D3D] cursor-pointer shrink-0"
                aria-label={t.news.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {activeNews.cover_image_url && isValidSafeUrl(activeNews.cover_image_url) && (
              <img
                src={activeNews.cover_image_url}
                alt={activeNews.title_ar}
                referrerPolicy="no-referrer"
                className="w-full h-48 object-cover rounded-2xl"
              />
            )}
            <p className="text-sm leading-loose text-[#3C3252] dark:text-[#D5CCE6] whitespace-pre-line">
              {lang === 'ar'
                ? activeNews.content_ar
                : activeNews.content_en || activeNews.content_ar}
            </p>
          </div>
        </div>
      )}

      {/* Featured Offer Details Modal */}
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
                onClick={(e) => handleToggleFavorite(e, selectedOffer.id)}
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
