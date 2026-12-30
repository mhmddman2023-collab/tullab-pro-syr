import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Building2,
  Coffee,
  FlaskConical,
  Globe,
  Hotel,
  MapPin,
  PenTool,
  Phone,
  RefreshCw,
  Search,
  Store,
  Tag,
  Utensils,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import {
  clearDirectoryCache,
  fetchDirectoryListings,
} from '../services/dataService';
import {
  resolveBusinessMapsUrl,
  resolveBusinessWebsiteUrl,
  toUserFriendlyError,
} from '../lib/errors';
import {
  BusinessDetailsModal,
  getSafeGovernorateName,
  safeText,
} from '../components/directory/BusinessDetailsModal';
import {
  ImageGallerySlider,
  collectBusinessImages,
} from '../components/common/ImageGallerySlider';
import type { DirectoryListing, Governorate } from '../types';

export type DedicatedBusinessCategory =
  | 'stores'
  | 'restaurants'
  | 'cafes'
  | 'hotels'
  | 'stationery'
  | 'bookstores'
  | 'institutes'
  | 'services';

interface CategoryDirectoryPageProps {
  category: DedicatedBusinessCategory;
  backRoute: 'home' | 'directory';
}

const DEFAULT_META = {
  icon: Store,
  subtitleAr: 'استكشف الجهات المتاحة حالياً للطلاب مع العناوين ومعلومات التواصل.',
  subtitleEn: 'Explore listings currently available for students with addresses and contact details.',
};

const CATEGORY_META: Record<
  DedicatedBusinessCategory,
  {
    icon: React.ComponentType<{ className?: string }>;
    subtitleAr: string;
    subtitleEn: string;
  }
> = {
  stores: {
    icon: Store,
    subtitleAr: 'استكشف المتاجر المتاحة حالياً للطلاب مع العناوين ومعلومات التواصل.',
    subtitleEn: 'Explore stores currently available for students with addresses and contact details.',
  },
  restaurants: {
    icon: Utensils,
    subtitleAr: 'استكشف المطاعم المتاحة حالياً للطلاب مع العناوين ومعلومات التواصل.',
    subtitleEn: 'Explore restaurants currently available for students with addresses and contact details.',
  },
  cafes: {
    icon: Coffee,
    subtitleAr: 'تصفح المقاهي المناسبة للدراسة واللقاءات الطلابية.',
    subtitleEn: 'Browse cafés suitable for studying and student meetups.',
  },
  hotels: {
    icon: Hotel,
    subtitleAr: 'اطّلع على الفنادق المتاحة مع تفاصيل الموقع والتواصل.',
    subtitleEn: 'View available hotels with location and contact details.',
  },
  stationery: {
    icon: PenTool,
    subtitleAr: 'متاجر القرطاسية ومستلزمات الدراسة المتاحة حالياً.',
    subtitleEn: 'Stationery stores and study supplies currently available.',
  },
  bookstores: {
    icon: BookOpen,
    subtitleAr: 'المكتبات والكتب والمراجع الأكاديمية المتوفرة للطلاب.',
    subtitleEn: 'Bookstores, libraries, and academic references available for students.',
  },
  institutes: {
    icon: Building2,
    subtitleAr: 'المعاهد التعليمية والتدريبية المسجلة حالياً في طلاب برو.',
    subtitleEn: 'Educational and training institutes currently listed on TULLAB PRO.',
  },
  services: {
    icon: Briefcase,
    subtitleAr: 'الخدمات الطلابية المتاحة لدعم مسيرتك الجامعية.',
    subtitleEn: 'Student services available to support your university journey.',
  },
};

const CategoryListingCard = React.memo(function CategoryListingCard({
  item,
  pageTitle,
  CategoryIcon,
  onSelect,
}: {
  item: DirectoryListing;
  pageTitle: string;
  CategoryIcon: React.ComponentType<{ className?: string }>;
  onSelect: (listing: DirectoryListing) => void;
}) {
  const { t, lang } = useApp();

  const nameAr = safeText(item.name_ar);
  const nameEn = safeText(item.name_en);
  const title = (lang === 'ar' ? nameAr || nameEn : nameEn || nameAr) || pageTitle;

  const descAr = safeText(item.description_ar);
  const descEn = safeText(item.description_en);
  const desc = lang === 'ar' ? descAr || descEn : descEn || descAr;

  const addrAr = safeText(item.address_ar);
  const addrEn = safeText(item.address_en);
  const address = lang === 'ar' ? addrAr || addrEn : addrEn || addrAr;

  const govName = getSafeGovernorateName(
    item.governorate as Governorate | Governorate[] | null | undefined,
    lang
  );

  const phoneText = safeText(item.phone);
  const telHref = phoneText ? phoneText.replace(/[^\d+]/g, '') : '';
  const safeMaps = resolveBusinessMapsUrl(item);
  const safeWebsite = resolveBusinessWebsiteUrl(item);

  const galleryImages = collectBusinessImages(item);

  const topOffer = Array.isArray(item.linkedOffers) ? item.linkedOffers[0] : null;
  const isTestListing = nameAr.includes('تجربة');

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className="text-start tp-glass-card rounded-3xl overflow-hidden hover:border-[#4F2987]/50 transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col"
    >
      <ImageGallerySlider
        images={galleryImages}
        alt={title}
        className="h-40 w-full bg-[#EFE9F9] dark:bg-[#241A38] flex items-center justify-center"
        fallback={
          <CategoryIcon className="w-10 h-10 text-[#4F2987]/35 dark:text-[#E4C981]/35" />
        }
      />

      <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#4F2987] dark:text-[#E4C981]">
              {pageTitle}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {isTestListing && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F3EEFB] dark:bg-[#2E2247] text-[#5B359A] dark:text-[#D8C5FA]"
                  title={t.directory.testListingBadge}
                >
                  <FlaskConical className="w-3 h-3" />
                  <span>{t.directory.testListingBadge}</span>
                </span>
              )}
              {item.is_verified && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] dark:bg-[#132E24] text-[#0F766E] dark:text-[#5EEAD4]"
                  title={t.directory.verifiedBadge}
                >
                  <BadgeCheck className="w-3 h-3" />
                  <span>{t.directory.verifiedBadge}</span>
                </span>
              )}
            </div>
          </div>
          <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] line-clamp-1">
            {title}
          </h2>
          {desc && (
            <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] line-clamp-2 leading-relaxed">
              {desc}
            </p>
          )}
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[#F0ECF7] dark:border-[#281F3D]">
          {(govName || address) && (
            <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3] flex items-center gap-1.5 min-w-0">
              <MapPin className="w-3.5 h-3.5 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
              <span className="truncate">
                {govName}
                {govName && address ? ' · ' : ''}
                {address}
              </span>
            </div>
          )}
          {phoneText && telHref && (
            <a
              href={`tel:${telHref}`}
              onClick={(e) => e.stopPropagation()}
              className="text-[11px] font-semibold text-[#3D1F69] dark:text-[#E4C981] hover:underline inline-flex items-center gap-1.5"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span dir="ltr">{phoneText}</span>
            </a>
          )}
          {topOffer && safeText(topOffer.discount_label) && (
            <div className="text-[11px] font-bold text-[#4F2987] dark:text-[#E4C981] flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{safeText(topOffer.discount_label)}</span>
            </div>
          )}
          {(safeMaps || safeWebsite) && (
            <div className="flex flex-wrap gap-2 pt-1.5">
              {safeMaps && (
                <a
                  href={safeMaps}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="flex-1 min-w-[110px] min-h-[36px] px-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.directory.openMap}</span>
                </a>
              )}
              {safeWebsite && (
                <a
                  href={safeWebsite}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="flex-1 min-w-[110px] min-h-[36px] px-3 rounded-xl tp-glass-btn hover:border-[#4F2987] text-[#1A1328] dark:text-[#F4EFFB] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.directory.website}</span>
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export function CategoryDirectoryPage({ category, backRoute }: CategoryDirectoryPageProps) {
  const {
    t,
    lang,
    navigate,
    governorates,
    directoryIntent,
    clearDirectoryIntent,
  } = useApp();

  const meta = CATEGORY_META[category] ?? DEFAULT_META;
  const CategoryIcon = meta.icon;
  const pageTitle = t.directory.categories[category] ?? t.directory.title;
  const pageSubtitle = lang === 'ar' ? meta.subtitleAr : meta.subtitleEn;

  const [listings, setListings] = useState<DirectoryListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedGovId, setSelectedGovId] = useState<string>('all');
  const [activeListing, setActiveListing] = useState<DirectoryListing | null>(null);
  const pendingListingIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const countRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    countRef.current = listings.length;
  }, [listings.length]);

  const loadCategoryListings = useCallback(
    async (opts?: { forceRefresh?: boolean; silent?: boolean }) => {
      const requestId = ++requestIdRef.current;
      if (!opts?.silent) {
        setLoading(true);
        setLoadError(null);
      }

      try {
        const result = await fetchDirectoryListings({
          category,
          includeInactive: false,
          throwOnError: true,
          forceRefresh: opts?.forceRefresh,
          preserveOnEmpty: Boolean(opts?.silent && countRef.current > 0),
        });

        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        const rows = Array.isArray(result?.listings) ? result.listings : [];
        const exactRows = rows.filter(
          (item) => item && item.is_active === true && item.category === category
        );
        if (opts?.silent && exactRows.length === 0 && countRef.current > 0) {
          console.warn(`[category-${category}] silent refresh returned empty; preserving previous data`);
          setLoadError(toUserFriendlyError(new Error('EMPTY_REFRESH_RESULT'), lang));
          return;
        }
        setListings(exactRows);
        setLoadError(null);

        if (pendingListingIdRef.current) {
          const match = exactRows.find((item) => item.id === pendingListingIdRef.current);
          if (match) {
            setActiveListing(match);
            pendingListingIdRef.current = null;
          }
        }
      } catch (err) {
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        console.error(`[category-${category}] load failed:`, err);
        setLoadError(toUserFriendlyError(err, lang));
      } finally {
        if (mountedRef.current && !opts?.silent && requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [category, lang]
  );

  useEffect(() => {
    void loadCategoryListings();
  }, [loadCategoryListings]);

  useEffect(() => {
    if (!directoryIntent) return;
    if (directoryIntent.category && directoryIntent.category !== category) return;
    if (typeof directoryIntent.searchQuery === 'string') {
      setSearch(directoryIntent.searchQuery);
    }
    if (directoryIntent.selectedListingId) {
      pendingListingIdRef.current = directoryIntent.selectedListingId;
      const existing = listings.find((item) => item.id === directoryIntent.selectedListingId);
      if (existing) {
        setActiveListing(existing);
        pendingListingIdRef.current = null;
      }
    }
    clearDirectoryIntent();
  }, [directoryIntent, category, clearDirectoryIntent, listings]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let debounceTimer: number | null = null;
    const handleChange = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        clearDirectoryCache();
        void loadCategoryListings({ forceRefresh: true, silent: true });
      }, 250);
    };

    let channel: ReturnType<typeof client.channel> | null = null;
    try {
      const channelId = `category-live-${category}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      channel = client
        .channel(channelId)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'businesses' }, handleChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offers' }, handleChange)
        .subscribe();
    } catch (err) {
      console.warn(`[category-${category}] realtime subscription failed:`, err);
    }

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (channel) {
        void client.removeChannel(channel);
      }
    };
  }, [category, loadCategoryListings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listings.filter((item) => {
      if (!item || item.category !== category || item.is_active !== true) return false;
      if (selectedGovId !== 'all' && item.governorate_id !== selectedGovId) return false;
      if (!q) return true;
      const gov = item.governorate as Governorate | Governorate[] | null | undefined;
      const normalizedGov = Array.isArray(gov) ? gov[0] : gov;
      return [
        item.name_ar,
        item.name_en,
        item.description_ar,
        item.description_en,
        item.address_ar,
        item.address_en,
        item.phone,
        normalizedGov?.name_ar,
        normalizedGov?.name_en,
      ].some((f) => safeText(f).toLowerCase().includes(q));
    });
  }, [listings, category, selectedGovId, search]);

  const handleRefresh = async () => {
    clearDirectoryCache();
    await loadCategoryListings({ forceRefresh: true });
  };

  const hasFilters = selectedGovId !== 'all' || search.trim() !== '';

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate(backRoute)}
            aria-label={t.common.back}
            className="w-10 h-10 rounded-xl tp-glass-btn flex items-center justify-center hover:border-[#4F2987] cursor-pointer shrink-0 mt-0.5 transition-all"
          >
            <ArrowRight className="w-5 h-5 ltr:rotate-180" />
          </button>
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB] flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] inline-flex items-center justify-center shrink-0">
                <CategoryIcon className="w-5 h-5" />
              </span>
              <span>{pageTitle}</span>
              {!loading && (
                <span className="text-xs font-bold text-[#6D6282] dark:text-[#ACA0C3] tabular-nums">
                  ({filtered.length})
                </span>
              )}
            </h1>
            <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] leading-relaxed">
              {pageSubtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          className="min-h-[38px] px-3.5 rounded-xl tp-glass-btn hover:border-[#4F2987] text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 transition-all"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {/* Search & Governorate Filter */}
      <div className="tp-glass rounded-3xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7B6F93] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.directory.searchPlaceholder}
            className="w-full min-h-[44px] rounded-xl border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] ps-10 pe-3 text-sm outline-none focus:border-[#4F2987]"
          />
        </div>

        <select
          value={selectedGovId}
          onChange={(e) => setSelectedGovId(e.target.value)}
          aria-label={t.directory.allGovernorates}
          className="sm:w-56 min-h-[44px] rounded-xl border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] px-3 text-sm outline-none focus:border-[#4F2987]"
        >
          <option value="all">{t.directory.allGovernorates}</option>
          {governorates.map((g) => (
            <option key={g.id} value={g.id}>
              {lang === 'ar' ? g.name_ar : g.name_en}
            </option>
          ))}
        </select>
      </div>

      {loadError && listings.length > 0 && (
        <div className="rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#5C2333] p-3.5 flex items-center justify-between gap-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="font-bold underline shrink-0 cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Listings Grid / Error / Empty */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-60 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse"
            />
          ))}
        </div>
      ) : loadError && listings.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#F5CBD4] dark:border-[#5C2333] text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.directory.categoryLoadErrorTitle.replace('{category}', pageTitle)}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto leading-relaxed">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="min-h-[40px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t.common.retry}</span>
          </button>
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <CategoryListingCard
              key={item.id}
              item={item}
              pageTitle={pageTitle}
              CategoryIcon={CategoryIcon}
              onSelect={setActiveListing}
            />
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#F4EFFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center mx-auto">
            <CategoryIcon className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {hasFilters && listings.length > 0
              ? t.directory.noResults
              : t.directory.categoryEmptyTitle.replace('{category}', pageTitle)}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto leading-relaxed">
            {t.directory.categoryEmptyDesc}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedGovId('all');
                setSearch('');
              }}
              className="min-h-[40px] px-4 rounded-xl border border-[#4F2987] dark:border-[#D4B46A] text-[#4F2987] dark:text-[#E4C981] text-xs font-bold cursor-pointer hover:bg-[#F6F2FC] dark:hover:bg-[#261D3A]"
            >
              {t.directory.clearFilters}
            </button>
          )}
        </div>
      )}

      {activeListing && (
        <BusinessDetailsModal
          listing={activeListing}
          categoryLabel={pageTitle}
          CategoryIcon={CategoryIcon}
          onClose={() => setActiveListing(null)}
        />
      )}
    </div>
  );
}
