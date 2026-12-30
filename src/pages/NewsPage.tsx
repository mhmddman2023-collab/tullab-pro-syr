import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Newspaper, RefreshCw, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import { fetchPublishedNews } from '../services/dataService';
import { isValidSafeUrl, toUserFriendlyError } from '../lib/errors';
import type { NewsCategory, NewsItem } from '../types';

const NEWS_CATEGORIES: Array<NewsCategory | 'all'> = [
  'all',
  'universities',
  'announcements',
  'education',
  'scholarships',
  'important',
  'app_updates',
];

export function NewsPage() {
  const { t, lang } = useApp();
  const [category, setCategory] = useState<NewsCategory | 'all'>('all');
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeArticle, setActiveArticle] = useState<NewsItem | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const newsRequestIdRef = useRef(0);
  const itemsCountRef = useRef(0);

  useEffect(() => {
    itemsCountRef.current = items.length;
  }, [items.length]);

  const loadNews = useCallback(
    async (opts?: { silent?: boolean }) => {
      const requestId = ++newsRequestIdRef.current;
      if (!opts?.silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const rows = await fetchPublishedNews(category, undefined, { throwOnError: true });
        if (!mountedRef.current || requestId !== newsRequestIdRef.current) return;
        if (opts?.silent && rows.length === 0 && itemsCountRef.current > 0) {
          console.warn('[news-page] silent refresh returned empty; preserving previous items');
          setLoadError(toUserFriendlyError(new Error('EMPTY_REFRESH_RESULT'), lang));
          return;
        }
        setItems(rows);
        setLoadError(null);
      } catch (err) {
        if (mountedRef.current && requestId === newsRequestIdRef.current) {
          console.error('[news-page] load failed:', err);
          setLoadError(toUserFriendlyError(err, lang));
        }
      } finally {
        if (mountedRef.current && !opts?.silent && requestId === newsRequestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [category, lang]
  );

  useEffect(() => {
    void loadNews();
  }, [loadNews]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let debounceTimer: number | null = null;
    const handleChange = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void loadNews({ silent: true });
      }, 250);
    };

    const channel = client
      .channel('news-page-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'news' }, handleChange)
      .subscribe();

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      void client.removeChannel(channel);
    };
  }, [loadNews]);

  useEffect(() => {
    if (!activeArticle) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveArticle(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeArticle]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.news.title}
        </h1>
        <p className="text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1">{t.news.subtitle}</p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {NEWS_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              category === cat
                ? 'bg-[#4F2987] text-white'
                : 'bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] text-[#4E4364] dark:text-[#C5BCD9] hover:border-[#4F2987]/50'
            }`}
          >
            {cat === 'all' ? t.news.allCategories : t.news.categories[cat]}
          </button>
        ))}
      </div>

      {loadError && items.length > 0 && (
        <div className="rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#5C2333] p-3.5 flex items-center justify-between gap-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadNews()}
            className="font-bold underline shrink-0 cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse"
            />
          ))}
        </div>
      ) : loadError && items.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#F5CBD4] dark:border-[#5C2333] text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] mx-auto flex items-center justify-center">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {lang === 'ar' ? 'تعذر تحميل الأخبار حالياً' : 'Unable to load news right now'}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => void loadNews()}
            className="min-h-[42px] px-5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] mx-auto flex items-center justify-center">
            <Newspaper className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.news.emptyTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {t.news.emptyDesc}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <article
              key={item.id}
              className="bg-white dark:bg-[#191327] rounded-3xl overflow-hidden border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col"
            >
              <div className="h-40 tp-hero-wallpaper relative">
                {item.cover_image_url && isValidSafeUrl(item.cover_image_url) && (
                  <img
                    src={item.cover_image_url}
                    alt={lang === 'ar' ? item.title_ar : item.title_en || item.title_ar}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                    {t.news.categories[item.category]}
                    {item.published_at
                      ? ` · ${new Date(item.published_at).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}`
                      : ''}
                  </div>
                  <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB] line-clamp-2">
                    {lang === 'ar' ? item.title_ar : item.title_en || item.title_ar}
                  </h2>
                  <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] line-clamp-3 leading-relaxed">
                    {lang === 'ar'
                      ? item.summary_ar || item.content_ar
                      : item.summary_en || item.content_en || item.summary_ar || item.content_ar}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveArticle(item)}
                  className="text-xs font-bold text-[#4F2987] dark:text-[#E4C981] hover:underline self-start cursor-pointer min-h-[34px]"
                >
                  {t.news.readMore}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {activeArticle && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#140B24]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setActiveArticle(null)}
        >
          <div
            className="w-full sm:max-w-xl max-h-[85vh] overflow-y-auto bg-white dark:bg-[#191327] rounded-t-3xl sm:rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] animate-sheet-up space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] mb-1">
                  {t.news.categories[activeArticle.category]}
                </div>
                <h2 className="text-xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                  {lang === 'ar'
                    ? activeArticle.title_ar
                    : activeArticle.title_en || activeArticle.title_ar}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[#F3EEFB] dark:hover:bg-[#271D3D] cursor-pointer shrink-0"
                aria-label={t.news.close}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm leading-loose text-[#3C3252] dark:text-[#D5CCE6] whitespace-pre-line">
              {lang === 'ar'
                ? activeArticle.content_ar
                : activeArticle.content_en || activeArticle.content_ar}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
