import { useEffect, useState } from 'react';
import { Newspaper, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchPublishedNews } from '../services/dataService';
import { isValidSafeUrl } from '../lib/errors';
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
  const [activeArticle, setActiveArticle] = useState<NewsItem | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublishedNews(category)
      .then((rows) => {
        if (active) setItems(rows);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category]);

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

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse"
            />
          ))}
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
                    alt={item.title_ar}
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
                      : item.summary_en || item.summary_ar || item.content_ar}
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
