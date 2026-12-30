import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Building2,
  Compass,
  FlaskConical,
  Globe,
  GraduationCap,
  MapPin,
  PenTool,
  RefreshCw,
  Search,
  Settings2,
  Store,
  Tag,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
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
import { DirectoryAdminManager } from '../components/directory/DirectoryAdminManager';
import {
  BusinessDetailsModal,
  getSafeGovernorateName,
  safeText,
} from '../components/directory/BusinessDetailsModal';
import {
  ImageGallerySlider,
  collectBusinessImages,
} from '../components/common/ImageGallerySlider';
import type { DirectoryBusinessCategory, DirectoryListing, Governorate } from '../types';

type StudentDirectoryCategory =
  | 'universities'
  | 'stationery'
  | 'bookstores'
  | 'institutes'
  | 'services';

const DIRECTORY_CATEGORIES: Array<{
  id: StudentDirectoryCategory;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'universities', icon: GraduationCap },
  { id: 'stationery', icon: PenTool },
  { id: 'bookstores', icon: BookOpen },
  { id: 'institutes', icon: Building2 },
  { id: 'services', icon: Briefcase },
];

const DIRECTORY_CATEGORY_SET = new Set<DirectoryBusinessCategory>(
  DIRECTORY_CATEGORIES.map((entry) => entry.id)
);

const HOME_DEDICATED_CATEGORY_SET = new Set<DirectoryBusinessCategory>([
  'stores',
  'restaurants',
  'cafes',
  'hotels',
]);

const CATEGORY_ICON_MAP = new Map<
  DirectoryBusinessCategory,
  React.ComponentType<{ className?: string }>
>([
  ...DIRECTORY_CATEGORIES.map(
    (entry) => [entry.id, entry.icon] as [DirectoryBusinessCategory, React.ComponentType<{ className?: string }>]
  ),
  ['stores', Store],
]);

function DirectoryListingCard({
  item,
  onSelect,
}: {
  item: DirectoryListing;
  onSelect: (listing: DirectoryListing) => void;
}) {
  const { t, lang } = useApp();

  const catLabel = t.directory.categories[item.category] ?? t.directory.title;
  const nameAr = safeText(item.name_ar);
  const nameEn = safeText(item.name_en);
  const title = (lang === 'ar' ? nameAr || nameEn : nameEn || nameAr) || catLabel;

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

  const galleryImages = collectBusinessImages(item);

  const CategoryIcon = CATEGORY_ICON_MAP.get(item.category) || Store;
  const topOffer = Array.isArray(item.linkedOffers) ? item.linkedOffers[0] : null;
  const isTestListing = nameAr.includes('تجربة');
  const safeMaps = resolveBusinessMapsUrl(item);
  const safeWebsite = resolveBusinessWebsiteUrl(item);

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
        className="h-36 w-full bg-[#EFE9F9] dark:bg-[#241A38] flex items-center justify-center"
        fallback={
          <CategoryIcon className="w-10 h-10 text-[#4F2987]/35 dark:text-[#E4C981]/35" />
        }
      />

      <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[#4F2987] dark:text-[#E4C981]">
              {catLabel}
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
          <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] line-clamp-1">
            {title}
          </h3>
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
}

export function StudentDirectoryPage() {
  const { t, lang, navigate, openDirectory, openOffers, governorates, directoryIntent, clearDirectoryIntent } = useApp();
  const { profile } = useAuth();

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';

  const [manageMode, setManageMode] = useState(false);
  const [listings, setListings] = useState<DirectoryListing[]>([]);
  const [extendedSchemaReady, setExtendedSchemaReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadErrorMessage, setLoadErrorMessage] = useState<string | null>(null);

  const [selectedGovId, setSelectedGovId] = useState<string>('all');
  const [search, setSearch] = useState(directoryIntent?.searchQuery ?? '');
  const [activeListing, setActiveListing] = useState<DirectoryListing | null>(null);
  const pendingListingIdRef = useRef<string | null>(
    directoryIntent?.selectedListingId ?? null
  );
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const listingsRequestIdRef = useRef(0);
  const listingsCountRef = useRef(0);

  useEffect(() => {
    listingsCountRef.current = listings.length;
  }, [listings.length]);

  const loadListings = useCallback(
    async (opts?: { forceRefresh?: boolean; silent?: boolean }) => {
      const requestId = ++listingsRequestIdRef.current;
      if (!opts?.silent) {
        setLoading(true);
        setLoadError(false);
        setLoadErrorMessage(null);
      }

      try {
        const result = await fetchDirectoryListings({
          includeInactive: isAdmin && manageMode,
          throwOnError: true,
          forceRefresh: opts?.forceRefresh,
          preserveOnEmpty: Boolean(opts?.silent && listingsCountRef.current > 0),
        });

        if (!mountedRef.current || requestId !== listingsRequestIdRef.current) return;
        const rows = Array.isArray(result?.listings) ? result.listings : [];
        if (opts?.silent && rows.length === 0 && listingsCountRef.current > 0) {
          console.warn('[directory-page] silent refresh returned empty; preserving previous listings');
          setLoadError(true);
          setLoadErrorMessage(toUserFriendlyError(new Error('EMPTY_REFRESH_RESULT'), lang));
          return;
        }
        setListings(rows);
        setExtendedSchemaReady(result.extendedSchemaReady);
        setLoadError(false);
        setLoadErrorMessage(null);

        if (pendingListingIdRef.current) {
          const match = rows.find((item) => item.id === pendingListingIdRef.current);
          if (match) {
            pendingListingIdRef.current = null;
            if (HOME_DEDICATED_CATEGORY_SET.has(match.category)) {
              openDirectory({ category: match.category, selectedListingId: match.id });
              return;
            }
            setActiveListing(match);
          }
        }
      } catch (error) {
        if (!mountedRef.current || requestId !== listingsRequestIdRef.current) return;
        console.error('[directory-page] load failed:', error);
        setLoadError(true);
        setLoadErrorMessage(toUserFriendlyError(error, lang));
      } finally {
        if (mountedRef.current && !opts?.silent && requestId === listingsRequestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [isAdmin, manageMode, lang, openDirectory]
  );

  useEffect(() => {
    if (!directoryIntent) return;
    if (typeof directoryIntent.searchQuery === 'string') {
      setSearch(directoryIntent.searchQuery);
    }
    if (directoryIntent.selectedListingId) {
      pendingListingIdRef.current = directoryIntent.selectedListingId;
      const existing = listings.find(
        (item) => item.id === directoryIntent.selectedListingId
      );
      if (existing) {
        pendingListingIdRef.current = null;
        if (HOME_DEDICATED_CATEGORY_SET.has(existing.category)) {
          clearDirectoryIntent();
          openDirectory({ category: existing.category, selectedListingId: existing.id });
          return;
        }
        setActiveListing(existing);
      }
    }
    clearDirectoryIntent();
  }, [directoryIntent, clearDirectoryIntent, listings, openDirectory]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  // Automatically refresh category counts & listings whenever public.businesses changes
  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let debounceTimer: number | null = null;
    const handleChange = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        clearDirectoryCache();
        void loadListings({ forceRefresh: true, silent: true });
      }, 250);
    };

    let channel: ReturnType<typeof client.channel> | null = null;
    try {
      const channelId = `student-directory-live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      channel = client
        .channel(channelId)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'businesses' }, handleChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'offers' }, handleChange)
        .subscribe();
    } catch (err) {
      console.warn('[directory-page] realtime subscription failed:', err);
    }

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      if (channel) {
        void client.removeChannel(channel);
      }
    };
  }, [loadListings]);

  useEffect(() => {
    if (!isAdmin && manageMode) {
      setManageMode(false);
    }
  }, [isAdmin, manageMode]);

  // Show only active records belonging to the 5 Student Directory categories
  const publicListings = useMemo(
    () =>
      listings.filter(
        (item) => item.is_active === true && DIRECTORY_CATEGORY_SET.has(item.category)
      ),
    [listings]
  );

  // Scoped to selected governorate so card counts always match what appears on selection
  const govScopedListings = useMemo(() => {
    if (selectedGovId === 'all') return publicListings;
    return publicListings.filter((item) => item.governorate_id === selectedGovId);
  }, [publicListings, selectedGovId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<StudentDirectoryCategory, number> = {
      universities: 0,
      stationery: 0,
      bookstores: 0,
      institutes: 0,
      services: 0,
    };
    for (const item of govScopedListings) {
      if (item.category in counts) {
        counts[item.category as StudentDirectoryCategory] += 1;
      }
    }
    return counts;
  }, [govScopedListings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return govScopedListings.filter((item) => {
      if (!q) return true;
      const gov = item.governorate as Governorate | Governorate[] | null | undefined;
      const normalizedGov = Array.isArray(gov) ? gov[0] : gov;
      const fields = [
        item.name_ar,
        item.name_en,
        item.description_ar,
        item.description_en,
        item.address_ar,
        item.address_en,
        normalizedGov?.name_ar,
        normalizedGov?.name_en,
      ];
      return fields.some((f) => safeText(f).toLowerCase().includes(q));
    });
  }, [govScopedListings, search]);

  const getCategoryLabel = (id: StudentDirectoryCategory) => t.directory.categories[id];

  const handleCategoryClick = (id: StudentDirectoryCategory) => {
    openDirectory({ category: id });
  };

  const handleRefresh = useCallback(async () => {
    clearDirectoryCache();
    await loadListings({ forceRefresh: true });
  }, [loadListings]);

  const hasFilters = selectedGovId !== 'all' || search.trim() !== '';

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate('home')}
            aria-label={t.common.back}
            className="w-10 h-10 rounded-xl tp-glass-btn flex items-center justify-center hover:border-[#4F2987] cursor-pointer shrink-0 mt-0.5 transition-all"
          >
            <ArrowRight className="w-5 h-5 ltr:rotate-180" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB] flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#4F2987] dark:text-[#E4C981]" />
              <span>{t.directory.title}</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1">
              {t.directory.subtitle}
            </p>
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => setManageMode((prev) => !prev)}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors shrink-0 ${
              manageMode
                ? 'bg-[#F4EFFB] dark:bg-[#291E42] text-[#4F2987] dark:text-[#E4C981] border border-[#D7C7F0] dark:border-[#4A3870]'
                : 'bg-[#4F2987] hover:bg-[#3D1F69] text-white'
            }`}
          >
            <Settings2 className="w-4 h-4" />
            <span>{manageMode ? t.directory.backToDirectory : t.directory.manageBtn}</span>
          </button>
        )}
      </div>

      {/* Admin Management View (role-gated) */}
      {isAdmin && manageMode ? (
        <DirectoryAdminManager
          listings={listings}
          extendedSchemaReady={extendedSchemaReady}
          onRefresh={handleRefresh}
        />
      ) : (
        <>
          {/* 5 Required Student Directory Categories (each opens its dedicated page) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-end gap-2">
              <span className="text-[11px] font-medium text-[#6D6282] dark:text-[#ACA0C3] tabular-nums">
                {loading ? '' : `${govScopedListings.length} ${t.directory.businessCountLabel}`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
              {DIRECTORY_CATEGORIES.map(({ id, icon: Icon }) => {
                const count = categoryCounts[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleCategoryClick(id)}
                    className="px-3 py-3.5 rounded-2xl tp-glass-btn flex items-center gap-2.5 text-start transition-all cursor-pointer active:scale-[0.98] hover:-translate-y-0.5 text-[#352B49] dark:text-[#DFD8EB] hover:border-[#4F2987]/60"
                  >
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981]">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold leading-tight truncate">
                        {getCategoryLabel(id)}
                      </div>
                      <div className="text-[10px] font-semibold mt-0.5 tabular-nums text-[#6D6282] dark:text-[#ACA0C3]">
                        {loading ? '–' : count}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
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
                <span>{loadErrorMessage || t.directory.loadErrorDesc}</span>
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

          {/* Listings Grid / Load Error / Empty State */}
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-56 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse"
                />
              ))}
            </div>
          ) : loadError && listings.length === 0 ? (
            <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#F5CBD4] dark:border-[#5C2333] text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                {t.directory.loadErrorTitle}
              </h3>
              <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto leading-relaxed">
                {loadErrorMessage || t.directory.loadErrorDesc}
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
                <DirectoryListingCard
                  key={item.id}
                  item={item}
                  onSelect={setActiveListing}
                />
              ))}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#F4EFFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center mx-auto">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                {search.trim() || (hasFilters && publicListings.length > 0)
                  ? t.directory.noResults
                  : t.directory.emptyTitle}
              </h3>
              <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto leading-relaxed">
                {t.directory.emptyDesc}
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
        </>
      )}

      {activeListing && (
        <BusinessDetailsModal
          listing={activeListing}
          categoryLabel={t.directory.categories[activeListing.category] ?? t.directory.title}
          CategoryIcon={CATEGORY_ICON_MAP.get(activeListing.category) || Store}
          onClose={() => setActiveListing(null)}
        />
      )}
    </div>
  );
}
