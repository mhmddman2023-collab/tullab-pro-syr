import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Coffee,
  Compass,
  Heart,
  Hotel,
  MapPin,
  Newspaper,
  RefreshCw,
  Search,
  Store,
  Tag,
  Utensils,
  X,
  ArrowLeft,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  clearNewsCache,
  clearOffersCache,
  fetchApprovedOffers,
  fetchPublishedNews,
  toggleFavoriteOffer,
} from '../services/dataService';
import { isValidSafeUrl, resolveBusinessMapsUrl, toUserFriendlyError } from '../lib/errors';
import { AiRobotIcon } from '../components/AiRobotIcon';
import { ListingDetailsView } from '../components/directory/ListingDetailsView';
import {
  ImageGallerySlider,
  collectOfferImages,
} from '../components/common/ImageGallerySlider';
import type { NewsItem, Offer } from '../types';

type HomeCategoryId = 'stores' | 'restaurants' | 'cafes' | 'hotels';

export function HomePage() {
  const { t, lang, navigate, openOffers, openDirectory, requireMember, showToast } = useApp();
  const { user, favoriteOfferIds, setFavoriteOfferIds } = useAuth();

  const [featuredOffers, setFeaturedOffers] = useState<Offer[]>([]);
  const [latestNews, setLatestNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [offersError, setOffersError] = useState<string | null>(null);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [activeNews, setActiveNews] = useState<NewsItem | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const [activeNewsIndex, setActiveNewsIndex] = useState(0);
  const [newsPaused, setNewsPaused] = useState(false);
  const newsTouchStartXRef = useRef<number | null>(null);
  const newsTouchStartYRef = useRef<number | null>(null);
  const newsDidSwipeRef = useRef(false);
  const mountedRef = useRef(true);

  const ArrowIcon = ArrowLeft;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const homeRequestIdRef = useRef(0);
  const featuredOffersCountRef = useRef(0);
  const latestNewsCountRef = useRef(0);

  useEffect(() => {
    featuredOffersCountRef.current = featuredOffers.length;
  }, [featuredOffers.length]);

  useEffect(() => {
    latestNewsCountRef.current = latestNews.length;
  }, [latestNews.length]);

  const loadHomeData = useCallback(async (opts?: { forceRefresh?: boolean; silent?: boolean }) => {
    const requestId = ++homeRequestIdRef.current;
    if (!opts?.silent) {
      setLoading(true);
    }
    const [offersResult, newsResult] = await Promise.allSettled([
      fetchApprovedOffers({
        featuredOnly: true,
        throwOnError: true,
        forceRefresh: opts?.forceRefresh,
        preserveOnEmpty: Boolean(opts?.silent && featuredOffersCountRef.current > 0),
      }),
      fetchPublishedNews('all', 6, { throwOnError: true }),
    ]);

    if (!mountedRef.current || requestId !== homeRequestIdRef.current) return;
    if (offersResult.status === 'fulfilled') {
      if (opts?.silent && offersResult.value.length === 0 && featuredOffersCountRef.current > 0) {
        console.warn('[home] silent refresh returned empty featured offers; preserving previous data');
        setOffersError(toUserFriendlyError(new Error('EMPTY_REFRESH_RESULT'), lang));
      } else {
        setFeaturedOffers(offersResult.value);
        setOffersError(null);
      }
    } else {
      console.error('[home] featured offers failed:', offersResult.reason);
      setOffersError(toUserFriendlyError(offersResult.reason, lang));
    }
    if (newsResult.status === 'fulfilled') {
      if (opts?.silent && newsResult.value.length === 0 && latestNewsCountRef.current > 0) {
        console.warn('[home] silent refresh returned empty news; preserving previous data');
        setNewsError(toUserFriendlyError(new Error('EMPTY_REFRESH_RESULT'), lang));
      } else {
        setLatestNews(newsResult.value);
        setNewsError(null);
      }
    } else {
      console.error('[home] latest news failed:', newsResult.reason);
      setNewsError(toUserFriendlyError(newsResult.reason, lang));
    }
    if (!opts?.silent) {
      setLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    void loadHomeData();
  }, [loadHomeData]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let debounceTimer: number | null = null;
    const handleChange = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        clearOffersCache();
        clearNewsCache();
        void loadHomeData({ forceRefresh: true, silent: true });
      }, 250);
    };

    const channel = client
      .channel('home-content-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'offers' }, handleChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'news' }, handleChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'businesses' }, handleChange)
      .subscribe();

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      void client.removeChannel(channel);
    };
  }, [loadHomeData]);

  useEffect(() => {
    if (!activeNews && !selectedOffer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedOffer) setSelectedOffer(null);
        else if (activeNews) setActiveNews(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeNews, selectedOffer]);

  useEffect(() => {
    if (latestNews.length > 0 && activeNewsIndex >= latestNews.length) {
      setActiveNewsIndex(0);
    }
  }, [latestNews.length, activeNewsIndex]);

  useEffect(() => {
    if (latestNews.length <= 1 || newsPaused || activeNews || selectedOffer) return;
    const timer = window.setInterval(() => {
      setActiveNewsIndex((prev) => (prev + 1) % latestNews.length);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [latestNews.length, newsPaused, activeNews, selectedOffer]);

  const handleNewsPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setNewsPaused(true);
    if (latestNews.length <= 1) return;
    newsTouchStartXRef.current = e.clientX;
    newsTouchStartYRef.current = e.clientY;
    newsDidSwipeRef.current = false;
  };

  const handleNewsPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      latestNews.length > 1 &&
      newsTouchStartXRef.current !== null &&
      newsTouchStartYRef.current !== null
    ) {
      const dx = e.clientX - newsTouchStartXRef.current;
      const dy = e.clientY - newsTouchStartYRef.current;
      if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
        newsDidSwipeRef.current = true;
        if (dx < 0) {
          setActiveNewsIndex((prev) => (prev + 1) % latestNews.length);
        } else {
          setActiveNewsIndex((prev) => (prev - 1 + latestNews.length) % latestNews.length);
        }
      }
    }
    newsTouchStartXRef.current = null;
    newsTouchStartYRef.current = null;
    setNewsPaused(false);
  };

  // Home categories in exact requested order: Stores, Restaurants, Cafés, Hotels
  const categories: Array<{
    id: HomeCategoryId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'stores', label: t.directory.categories.stores, icon: Store },
    { id: 'restaurants', label: t.offers.categories.restaurants, icon: Utensils },
    { id: 'cafes', label: t.offers.categories.cafes, icon: Coffee },
    { id: 'hotels', label: t.offers.categories.hotels, icon: Hotel },
  ];

  const handleCategoryClick = (id: HomeCategoryId) => {
    openDirectory({ category: id });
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

        {newsError && latestNews.length > 0 && (
          <div className="rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#5C2333] p-3.5 flex items-center justify-between gap-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{newsError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadHomeData({ forceRefresh: true })}
              className="font-bold underline shrink-0 cursor-pointer"
            >
              {t.common.retry}
            </button>
          </div>
        )}

        {loading ? (
          <div className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
        ) : latestNews.length > 0 ? (
          <div
            className="rounded-3xl overflow-hidden tp-glass-card hover:border-[#4F2987]/50 transition-colors select-none touch-pan-y"
            onMouseEnter={() => setNewsPaused(true)}
            onMouseLeave={() => setNewsPaused(false)}
            onFocus={() => setNewsPaused(true)}
            onBlur={() => setNewsPaused(false)}
            onPointerDown={handleNewsPointerDown}
            onPointerUp={handleNewsPointerUp}
            onPointerCancel={() => {
              newsTouchStartXRef.current = null;
              newsTouchStartYRef.current = null;
              setNewsPaused(false);
            }}
          >
            <div className="overflow-hidden">
              <div
                dir="ltr"
                className="flex w-full transition-transform duration-500 ease-out"
                style={{ transform: `translate3d(-${activeNewsIndex * 100}%, 0, 0)` }}
              >
                {latestNews.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (newsDidSwipeRef.current) {
                        newsDidSwipeRef.current = false;
                        return;
                      }
                      setActiveNews(item);
                    }}
                    className="w-full shrink-0 text-start cursor-pointer flex flex-col"
                  >
                    <div className="h-36 sm:h-40 w-full tp-hero-wallpaper relative flex items-end p-4">
                      {item.cover_image_url && isValidSafeUrl(item.cover_image_url) && (
                        <img
                          src={item.cover_image_url}
                          alt={lang === 'ar' ? item.title_ar : item.title_en || item.title_ar}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#1A0E30]/90 via-[#1A0E30]/35 to-transparent" />
                      <h2 className="relative text-sm sm:text-base font-bold text-white line-clamp-2 leading-snug">
                        {lang === 'ar' ? item.title_ar : item.title_en || item.title_ar}
                      </h2>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                      <p className="text-xs text-[#5C5172] dark:text-[#BCB2D0] line-clamp-2 leading-relaxed">
                        {lang === 'ar'
                          ? item.summary_ar || item.content_ar
                          : item.summary_en || item.content_en || item.summary_ar || item.content_ar}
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
            </div>

            {latestNews.length > 1 && (
              <div
                aria-label="Latest news pagination"
                className="flex items-center justify-center gap-1.5 pb-3 pt-0.5"
              >
                {latestNews.map((item, idx) => {
                  const isActive = idx === activeNewsIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={`${idx + 1} / ${latestNews.length}`}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveNewsIndex(idx);
                      }}
                      className={`rounded-full transition-all cursor-pointer ${
                        isActive
                          ? 'w-4 h-1.5 bg-[#4F2987] dark:bg-[#E4C981]'
                          : 'w-1.5 h-1.5 bg-[#CFC5E2] dark:bg-[#463666] hover:bg-[#4F2987]/60'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        ) : newsError && latestNews.length === 0 ? (
          <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#F5CBD4] dark:border-[#5C2333] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {lang === 'ar' ? 'تعذر تحميل آخر الأخبار' : 'Unable to load latest news'}
                </h2>
                <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] mt-0.5">
                  {newsError}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadHomeData({ forceRefresh: true })}
              className="min-h-[40px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t.common.retry}</span>
            </button>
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

      {/* C. HOME CATEGORIES (Only Restaurants, Cafés, and Hotels) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.offers.categoriesTitle}
          </h2>
        </div>

        <div className="grid grid-cols-2 min-[340px]:grid-cols-4 gap-2 sm:gap-2.5 lg:gap-3.5">
          {categories.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleCategoryClick(id)}
              className="group relative px-2 py-2.5 sm:px-3 sm:py-3 rounded-2xl bg-white/95 dark:bg-[#191327]/92 border border-[#E2D9F0] dark:border-[#342750] shadow-[0_6px_18px_rgba(46,23,80,0.08),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_8px_20px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-[#4F2987]/70 dark:hover:border-[#D4B46A]/60 hover:-translate-y-0.5 active:scale-[0.97] transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer min-w-0 backdrop-blur-md"
            >
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center bg-gradient-to-br from-[#5B2EA6] to-[#341A5E] text-[#F0DA98] shadow-[0_4px_12px_rgba(79,41,135,0.28)] group-hover:from-[#6A3BB5] group-hover:to-[#3D1F69] transition-colors shrink-0">
                <Icon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
              </div>
              <span className="text-[11px] sm:text-xs font-extrabold text-[#24163B] dark:text-[#F4EFFB] leading-tight text-center max-w-full truncate px-0.5">
                {label}
              </span>
            </button>
          ))}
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

        {offersError && featuredOffers.length > 0 && (
          <div className="rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#5C2333] p-3.5 flex items-center justify-between gap-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{offersError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                clearOffersCache();
                void loadHomeData({ forceRefresh: true });
              }}
              className="font-bold underline shrink-0 cursor-pointer"
            >
              {t.common.retry}
            </button>
          </div>
        )}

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
              const offerImages = collectOfferImages(offer);
              const rawBiz = Array.isArray(offer.business) ? offer.business[0] : offer.business;
              const safeMaps =
                resolveBusinessMapsUrl(rawBiz) || resolveBusinessMapsUrl(offer);
              return (
                <div
                  key={offer.id}
                  onClick={() => setSelectedOffer(offer)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedOffer(offer)}
                  className="text-start tp-glass-card rounded-3xl overflow-hidden hover:border-[#4F2987]/50 transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col"
                >
                  <ImageGallerySlider
                    images={offerImages}
                    alt={lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                    className="h-36 w-full bg-[#EFE9F9] dark:bg-[#241A38] flex items-center justify-center"
                    fallback={
                      <Tag className="w-9 h-9 text-[#4F2987]/40 dark:text-[#E4C981]/40" />
                    }
                  >
                    <button
                      type="button"
                      onClick={(e) => handleToggleFavorite(e, offer.id)}
                      aria-label={isFav ? t.offers.removeFromFavorites : t.offers.saveToFavorites}
                      className={`absolute top-3 end-3 z-10 w-9 h-9 rounded-full flex items-center justify-center shadow backdrop-blur-sm transition-colors cursor-pointer ${
                        isFav
                          ? 'bg-[#FDF2F4] text-[#B91C47]'
                          : 'bg-white/90 text-[#4E4364] hover:text-[#4F2987]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                    </button>
                  </ImageGallerySlider>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1">
                      <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                        {(lang === 'ar'
                          ? rawBiz?.name_ar
                          : rawBiz?.name_en || rawBiz?.name_ar) ||
                          t.offers.categories[offer.category]}{' '}
                        ·{' '}
                        <span className="font-bold text-[#4F2987] dark:text-[#E4C981]">
                          {offer.discount_label}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] line-clamp-1">
                        {lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                      </h3>
                    </div>
                    {(offer.governorate || safeMaps) && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0ECF7] dark:border-[#281F3D]">
                        {offer.governorate ? (
                          <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3] inline-flex items-center gap-1 min-w-0">
                            <MapPin className="w-3.5 h-3.5 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
                            <span className="truncate">
                              {lang === 'ar' ? offer.governorate.name_ar : offer.governorate.name_en}
                            </span>
                          </div>
                        ) : (
                          <span />
                        )}
                        {safeMaps && (
                          <a
                            href={safeMaps}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="shrink-0 min-h-[32px] px-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span>{t.directory.openMap}</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : offersError && featuredOffers.length === 0 ? (
          <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#F5CBD4] dark:border-[#5C2333] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {lang === 'ar' ? 'تعذر تحميل العروض المميزة' : 'Unable to load featured offers'}
                </h3>
                <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] mt-0.5">
                  {offersError}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                clearOffersCache();
                void loadHomeData({ forceRefresh: true });
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t.common.retry}</span>
            </button>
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
          role="dialog"
          aria-modal="true"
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
                alt={lang === 'ar' ? activeNews.title_ar : activeNews.title_en || activeNews.title_ar}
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

      {/* Featured Offer Details Page */}
      {selectedOffer && (
        <ListingDetailsView
          kind="offer"
          offer={selectedOffer}
          isFavorite={favoriteOfferIds.includes(selectedOffer.id)}
          onToggleFavorite={(offerId) => {
            requireMember(async () => {
              if (!user) return;
              const isFav = favoriteOfferIds.includes(offerId);
              try {
                const nowFav = await toggleFavoriteOffer(user.id, offerId, isFav);
                setFavoriteOfferIds((prev) =>
                  nowFav
                    ? Array.from(new Set([...prev, offerId]))
                    : prev.filter((id) => id !== offerId)
                );
              } catch (err) {
                showToast(toUserFriendlyError(err, lang), 'error');
              }
            });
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
