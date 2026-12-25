import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Coffee,
  Compass,
  ExternalLink,
  Globe,
  GraduationCap,
  Hotel,
  LayoutGrid,
  MapPin,
  MessageCircle,
  PenTool,
  Phone,
  RefreshCw,
  Search,
  Settings2,
  Store,
  Tag,
  Utensils,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  clearDirectoryCache,
  fetchDirectoryListings,
  normalizeWhatsappUrl,
} from '../services/dataService';
import { isValidSafeUrl } from '../lib/errors';
import { DirectoryAdminManager } from '../components/directory/DirectoryAdminManager';
import type { DirectoryBusinessCategory, DirectoryListing } from '../types';

type CategoryFilter = DirectoryBusinessCategory | 'all';

const REQUIRED_CATEGORIES: Array<{
  id: DirectoryBusinessCategory;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'restaurants', icon: Utensils },
  { id: 'cafes', icon: Coffee },
  { id: 'bookstores', icon: BookOpen },
  { id: 'stationery', icon: PenTool },
  { id: 'institutes', icon: Building2 },
  { id: 'services', icon: Briefcase },
  { id: 'hotels', icon: Hotel },
  { id: 'universities', icon: GraduationCap },
];

const CATEGORY_ICON_MAP = new Map<
  DirectoryBusinessCategory,
  React.ComponentType<{ className?: string }>
>([
  ...REQUIRED_CATEGORIES.map(
    (entry) => [entry.id, entry.icon] as [DirectoryBusinessCategory, React.ComponentType<{ className?: string }>]
  ),
  ['stores', Store],
]);

function getCoordsMapUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
}

export function StudentDirectoryPage() {
  const { t, lang, navigate, openOffers, governorates, directoryIntent, clearDirectoryIntent } = useApp();
  const { profile } = useAuth();

  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';

  const [manageMode, setManageMode] = useState(false);
  const [listings, setListings] = useState<DirectoryListing[]>([]);
  const [extendedSchemaReady, setExtendedSchemaReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>(
    directoryIntent?.category ?? 'all'
  );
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

const loadListings = useCallback(
  async (opts?: { forceRefresh?: boolean; silent?: boolean }) => {
    console.log('🔥 loadListings started');

    if (!opts?.silent) {
      setLoading(true);
    }

    setLoadError(false);

    try {
      const result = await fetchDirectoryListings({
        includeInactive: isAdmin && manageMode,
        throwOnError: true,
        forceRefresh: opts?.forceRefresh,
      });

      console.log('✅ Directory result:', result.listings.length);
      console.log('📦 Listings:', result.listings);
      console.log('Schema ready:', result.extendedSchemaReady);

      if (!mountedRef.current) return;

      setListings(result.listings);
      setExtendedSchemaReady(result.extendedSchemaReady);

      if (pendingListingIdRef.current) {
        const match = result.listings.find(
          (item) => item.id === pendingListingIdRef.current
        );

        if (match) {
          setActiveListing(match);
          pendingListingIdRef.current = null;
        }
      }
    } catch (error) {
      console.error('❌ Directory loading error:', error);

      if (!mountedRef.current) return;
      setLoadError(true);
    } finally {
      if (mountedRef.current && !opts?.silent) {
        setLoading(false);
      }
    }
  },
  [isAdmin, manageMode]
);

useEffect(() => {
  if (!directoryIntent) return;

  if (directoryIntent.category) {
    setSelectedCategory(directoryIntent.category);
  }

  if (typeof directoryIntent.searchQuery === 'string') {
    setSearch(directoryIntent.searchQuery);
  }

  if (directoryIntent.selectedListingId) {
    pendingListingIdRef.current = directoryIntent.selectedListingId;

    const existing = listings.find(
      (item) => item.id === directoryIntent.selectedListingId
    );

    if (existing) {
      setActiveListing(existing);
      pendingListingIdRef.current = null;
    }
  }

  clearDirectoryIntent();
}, [directoryIntent, clearDirectoryIntent, listings]);

useEffect(() => {
  void loadListings();
}, [loadListings]);


  // Automatically refresh category counts & listings whenever public.businesses changes
  useEffect(() => {
    const client = supabase;
    if (!client) return;

    const channel = client
      .channel('student-directory-businesses-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'businesses' },
        () => {
          clearDirectoryCache();
          void loadListings({ forceRefresh: true, silent: true });
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [loadListings]);

  useEffect(() => {
    if (!isAdmin && manageMode) {
      setManageMode(false);
    }
  }, [isAdmin, manageMode]);

  useEffect(() => {
    if (!activeListing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveListing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeListing]);

  // Strictly active & verified records for public view and category counts
  const publicListings = useMemo(
    () => listings.filter((item) => item.is_active === true && item.is_verified === true),
    [listings]
  );

  // Scoped to selected governorate so card counts always match what appears on selection
  const govScopedListings = useMemo(() => {
    if (selectedGovId === 'all') return publicListings;
    return publicListings.filter((item) => item.governorate_id === selectedGovId);
  }, [publicListings, selectedGovId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<DirectoryBusinessCategory, number> = {
      restaurants: 0,
      cafes: 0,
      bookstores: 0,
      stationery: 0,
      institutes: 0,
      services: 0,
      hotels: 0,
      universities: 0,
      stores: 0,
    };
    for (const item of govScopedListings) {
      if (item.category in counts) {
        counts[item.category] += 1;
      }
    }
    return counts;
  }, [govScopedListings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return govScopedListings.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      const fields = [
        item.name_ar,
        item.name_en,
        item.description_ar,
        item.description_en,
        item.address_ar,
        item.address_en,
        item.governorate?.name_ar,
        item.governorate?.name_en,
      ];
      return fields.some((f) => f && f.toLowerCase().includes(q));
    });
  }, [govScopedListings, selectedCategory, search]);

  const getCategoryLabel = (id: CategoryFilter) =>
    id === 'all' ? t.directory.allCategories : t.directory.categories[id];

  const handleCategoryClick = (id: CategoryFilter) => {
    setSelectedCategory(id);
  };

  const handleRefresh = useCallback(async () => {
    clearDirectoryCache();
    await loadListings({ forceRefresh: true });
  }, [loadListings]);

  const hasFilters = selectedCategory !== 'all' || selectedGovId !== 'all' || search.trim() !== '';

  const renderSocialLinks = (item: DirectoryListing) => {
    const s = item.social_links;
    if (!s) return null;
    const entries: Array<{ key: string; label: string; url: string }> = [];
    if (s.instagram && isValidSafeUrl(s.instagram)) {
      entries.push({ key: 'instagram', label: 'Instagram', url: s.instagram });
    }
    if (s.facebook && isValidSafeUrl(s.facebook)) {
      entries.push({ key: 'facebook', label: 'Facebook', url: s.facebook });
    }
    if (s.telegram && isValidSafeUrl(s.telegram)) {
      entries.push({ key: 'telegram', label: 'Telegram', url: s.telegram });
    }
    if (s.tiktok && isValidSafeUrl(s.tiktok)) {
      entries.push({ key: 'tiktok', label: 'TikTok', url: s.tiktok });
    }
    if (entries.length === 0) return null;
    return (
      <div className="space-y-2 pt-3 border-t border-[#EFEAF6] dark:border-[#2A2040]">
        <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.directory.socialLinks}
        </div>
        <div className="flex flex-wrap gap-2">
          {entries.map((entry) => (
            <a
              key={entry.key}
              href={entry.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 rounded-xl bg-[#F4EFFB] dark:bg-[#271D3D] hover:bg-[#E7DDF7] dark:hover:bg-[#33264F] text-[#4F2987] dark:text-[#E4C981] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <span>{entry.label}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate('home')}
            aria-label={t.common.back}
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] flex items-center justify-center hover:border-[#4F2987] cursor-pointer shrink-0 mt-0.5"
          >
            <ArrowRight className="w-5 h-5" />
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
          {/* All 8 Required Student Directory Categories (always visible with live counts) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleCategoryClick('all')}
                aria-pressed={selectedCategory === 'all'}
                className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-[#4F2987] text-white border-[#4F2987] shadow-sm'
                    : 'bg-white dark:bg-[#191327] text-[#352B49] dark:text-[#DFD8EB] border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/60'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>{t.directory.allCategories}</span>
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-extrabold inline-flex items-center justify-center tabular-nums ${
                    selectedCategory === 'all'
                      ? 'bg-white/20 text-[#F0DA98]'
                      : 'bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981]'
                  }`}
                >
                  {loading ? '–' : govScopedListings.length}
                </span>
              </button>
              <span className="text-[11px] font-medium text-[#6D6282] dark:text-[#ACA0C3] tabular-nums">
                {loading ? '' : `${govScopedListings.length} ${t.directory.businessCountLabel}`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {REQUIRED_CATEGORIES.map(({ id, icon: Icon }) => {
                const active = selectedCategory === id;
                const count = categoryCounts[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleCategoryClick(id)}
                    aria-pressed={active}
                    className={`px-3 py-3 rounded-2xl border flex items-center gap-2.5 text-start transition-all cursor-pointer active:scale-[0.98] ${
                      active
                        ? 'bg-gradient-to-b from-[#4F2987] to-[#341A5E] text-white border-[#4F2987] shadow-[0_6px_16px_rgba(79,41,135,0.2)]'
                        : 'bg-white dark:bg-[#191327] text-[#352B49] dark:text-[#DFD8EB] border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/60'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-white/15 text-[#F0DA98]'
                          : 'bg-[#F3EEFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold leading-tight truncate">
                        {getCategoryLabel(id)}
                      </div>
                      <div
                        className={`text-[10px] font-semibold mt-0.5 tabular-nums ${
                          active
                            ? 'text-[#F0DA98]'
                            : 'text-[#6D6282] dark:text-[#ACA0C3]'
                        }`}
                      >
                        {loading ? '–' : count}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search & Governorate Filter */}
          <div className="bg-white dark:bg-[#191327] rounded-3xl p-4 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm flex flex-col sm:flex-row gap-3">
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

          {/* Optional Link to Dedicated Universities Section when browsing Universities category */}
          {selectedCategory === 'universities' && (
            <div className="rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#F4EFFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {t.directory.categories.universities}
                  </h2>
                  <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] mt-0.5 leading-relaxed">
                    {t.directory.universitiesRedirectNote}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('universities')}
                className="min-h-[38px] px-4 rounded-xl border border-[#4F2987] dark:border-[#D4B46A] text-[#4F2987] dark:text-[#E4C981] hover:bg-[#F6F2FC] dark:hover:bg-[#261D3A] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors shrink-0"
              >
                <span>{t.directory.openUniversities}</span>
                <ArrowLeft className="w-3.5 h-3.5" />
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
          ) : loadError ? (
            <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#F5CBD4] dark:border-[#5C2333] text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                {t.directory.loadErrorTitle}
              </h3>
              <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto leading-relaxed">
                {t.directory.loadErrorDesc}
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
              {filtered.map((item) => {
                const title = lang === 'ar' ? item.name_ar : item.name_en || item.name_ar;
                const desc =
                  lang === 'ar'
                    ? item.description_ar
                    : item.description_en || item.description_ar;
                const address =
                  lang === 'ar' ? item.address_ar : item.address_en || item.address_ar;
                const coverSrc =
                  item.cover_image_url && isValidSafeUrl(item.cover_image_url)
                    ? item.cover_image_url
                    : null;
                const logoSrc =
                  item.logo_url && isValidSafeUrl(item.logo_url) ? item.logo_url : null;
                const CategoryIcon = CATEGORY_ICON_MAP.get(item.category) || Store;
                const topOffer = item.linkedOffers?.[0];

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveListing(item)}
                    className="text-start bg-white dark:bg-[#191327] rounded-3xl overflow-hidden border border-[#E7E2F1] dark:border-[#2C2244] hover:border-[#4F2987]/50 transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col shadow-sm"
                  >
                    <div className="h-36 w-full bg-[#EFE9F9] dark:bg-[#241A38] relative flex items-center justify-center overflow-hidden">
                      {coverSrc ? (
                        <img
                          src={coverSrc}
                          alt={title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : logoSrc ? (
                        <img
                          src={logoSrc}
                          alt={title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <CategoryIcon className="w-10 h-10 text-[#4F2987]/35 dark:text-[#E4C981]/35" />
                      )}
                      {coverSrc && logoSrc && (
                        <div className="w-11 h-11 rounded-2xl bg-white p-0.5 shadow-md overflow-hidden absolute bottom-2.5 start-3">
                          <img
                            src={logoSrc}
                            alt={title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover rounded-[14px]"
                          />
                        </div>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-[#4F2987] dark:text-[#E4C981]">
                            {t.directory.categories[item.category]}
                          </span>
                          {item.is_verified && (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] text-[#0F766E] dark:text-[#5EEAD4] font-semibold"
                              title={t.directory.verifiedBadge}
                            >
                              <BadgeCheck className="w-3.5 h-3.5" />
                              <span>{t.directory.verifiedBadge}</span>
                            </span>
                          )}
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
                        {(item.governorate || address) && (
                          <div className="text-[11px] text-[#6D6282] dark:text-[#ACA0C3] flex items-center gap-1.5 min-w-0">
                            <MapPin className="w-3.5 h-3.5 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
                            <span className="truncate">
                              {item.governorate
                                ? lang === 'ar'
                                  ? item.governorate.name_ar
                                  : item.governorate.name_en
                                : ''}
                              {item.governorate && address ? ' · ' : ''}
                              {address || ''}
                            </span>
                          </div>
                        )}
                        {topOffer && (
                          <div className="text-[11px] font-bold text-[#4F2987] dark:text-[#E4C981] flex items-center gap-1.5">
                            <Tag className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{topOffer.discount_label}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 sm:p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3 shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#F4EFFB] dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center mx-auto">
                <Compass className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                {search.trim()
                  ? t.directory.noResults
                  : selectedCategory !== 'all'
                    ? t.directory.categoryEmptyTitle.replace(
                        '{category}',
                        getCategoryLabel(selectedCategory)
                      )
                    : hasFilters && publicListings.length > 0
                      ? t.directory.noResults
                      : t.directory.emptyTitle}
              </h3>
              <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto leading-relaxed">
                {selectedCategory !== 'all' && !search.trim()
                  ? t.directory.categoryEmptyDesc
                  : t.directory.emptyDesc}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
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

      {/* Listing Details Modal */}
      {activeListing && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#140B24]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setActiveListing(null)}
        >
          <div
            className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#191327] rounded-t-3xl sm:rounded-3xl border border-[#E7E2F1] dark:border-[#2C2244] animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const title =
                lang === 'ar'
                  ? activeListing.name_ar
                  : activeListing.name_en || activeListing.name_ar;
              const desc =
                lang === 'ar'
                  ? activeListing.description_ar
                  : activeListing.description_en || activeListing.description_ar;
              const address =
                lang === 'ar'
                  ? activeListing.address_ar
                  : activeListing.address_en || activeListing.address_ar;
              const coverSrc =
                activeListing.cover_image_url && isValidSafeUrl(activeListing.cover_image_url)
                  ? activeListing.cover_image_url
                  : null;
              const logoSrc =
                activeListing.logo_url && isValidSafeUrl(activeListing.logo_url)
                  ? activeListing.logo_url
                  : null;
              const whatsappHref = normalizeWhatsappUrl(activeListing.whatsapp_url);
              const safeWhatsapp =
                whatsappHref && isValidSafeUrl(whatsappHref) ? whatsappHref : null;
              const safeMaps =
                activeListing.maps_url && isValidSafeUrl(activeListing.maps_url)
                  ? activeListing.maps_url
                  : getCoordsMapUrl(activeListing.latitude, activeListing.longitude);
              const safeWebsite =
                activeListing.website_url && isValidSafeUrl(activeListing.website_url)
                  ? activeListing.website_url
                  : null;
              const CategoryIcon = CATEGORY_ICON_MAP.get(activeListing.category) || Store;

              return (
                <>
                  <div className="h-44 sm:h-48 bg-[#EFE9F9] dark:bg-[#241A38] relative flex items-center justify-center overflow-hidden">
                    {coverSrc ? (
                      <img
                        src={coverSrc}
                        alt={title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : logoSrc ? (
                      <img
                        src={logoSrc}
                        alt={title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <CategoryIcon className="w-12 h-12 text-[#4F2987]/35 dark:text-[#E4C981]/35" />
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveListing(null)}
                      aria-label={t.common.close}
                      className="absolute top-3 end-3 w-10 h-10 rounded-full bg-white/90 text-[#1A1328] flex items-center justify-center shadow cursor-pointer"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    {coverSrc && logoSrc && (
                      <div className="w-14 h-14 rounded-2xl bg-white p-1 shadow-lg overflow-hidden absolute bottom-3 start-4">
                        <img
                          src={logoSrc}
                          alt={title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover rounded-xl"
                        />
                      </div>
                    )}
                  </div>

                  <div className="p-6 space-y-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981]">
                        <span>{t.directory.categories[activeListing.category]}</span>
                        {activeListing.is_verified && (
                          <span className="inline-flex items-center gap-1 text-[#0F766E] dark:text-[#5EEAD4]">
                            <BadgeCheck className="w-3.5 h-3.5" />
                            <span>{t.directory.verifiedBadge}</span>
                          </span>
                        )}
                      </div>
                      <h2 className="text-xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                        {title}
                      </h2>
                    </div>

                    {desc && (
                      <p className="text-sm text-[#4E4364] dark:text-[#C5BCD9] leading-relaxed whitespace-pre-line">
                        {desc}
                      </p>
                    )}

                    {/* Address & Governorate */}
                    {(activeListing.governorate || address) && (
                      <div className="flex items-start gap-2.5 text-xs sm:text-sm text-[#4E4364] dark:text-[#C5BCD9] pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                        <MapPin className="w-4 h-4 shrink-0 text-[#4F2987] dark:text-[#E4C981] mt-0.5" />
                        <div>
                          <div className="text-[11px] font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                            {t.directory.address}
                          </div>
                          <div>
                            {activeListing.governorate
                              ? lang === 'ar'
                                ? activeListing.governorate.name_ar
                                : activeListing.governorate.name_en
                              : ''}
                            {activeListing.governorate && address ? ' · ' : ''}
                            {address || ''}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Action Links (shown only when real non-empty values exist) */}
                    {(activeListing.phone || safeWhatsapp || safeWebsite || safeMaps) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                        {activeListing.phone && (
                          <a
                            href={`tel:${activeListing.phone.replace(/[^\d+]/g, '')}`}
                            className="min-h-[42px] px-3.5 rounded-xl bg-[#F4EFFB] dark:bg-[#271D3D] hover:bg-[#E7DDF7] dark:hover:bg-[#33264F] text-[#3D1F69] dark:text-[#E4C981] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <Phone className="w-4 h-4" />
                            <span dir="ltr">{activeListing.phone}</span>
                          </a>
                        )}
                        {safeWhatsapp && (
                          <a
                            href={safeWhatsapp}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[42px] px-3.5 rounded-xl bg-[#ECFDF5] dark:bg-[#132E24] hover:bg-[#D1FAE5] dark:hover:bg-[#1A3F32] text-[#047857] dark:text-[#6EE7B7] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                            <span>{t.directory.whatsapp}</span>
                          </a>
                        )}
                        {safeMaps && (
                          <a
                            href={safeMaps}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[42px] px-3.5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <MapPin className="w-4 h-4" />
                            <span>{t.directory.openMap}</span>
                          </a>
                        )}
                        {safeWebsite && (
                          <a
                            href={safeWebsite}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[42px] px-3.5 rounded-xl border border-[#DFD8EB] dark:border-[#32264B] hover:border-[#4F2987] text-[#1A1328] dark:text-[#F4EFFB] text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <Globe className="w-4 h-4" />
                            <span>{t.directory.website}</span>
                          </a>
                        )}
                      </div>
                    )}

                    {/* Social Media Links */}
                    {renderSocialLinks(activeListing)}

                    {/* Referenced Existing Offers (zero duplication) */}
                    {activeListing.linkedOffers && activeListing.linkedOffers.length > 0 && (
                      <div className="space-y-2.5 pt-3 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                        <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB] flex items-center gap-1.5">
                          <Tag className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />
                          <span>{t.directory.linkedOffersTitle}</span>
                        </div>
                        <div className="space-y-2">
                          {activeListing.linkedOffers.map((offer) => (
                            <div
                              key={offer.id}
                              className="rounded-2xl bg-[#F8F5FD] dark:bg-[#231A35] border border-[#E5DAF5] dark:border-[#362851] p-3 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                                  {lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar}
                                </div>
                                <div className="text-[11px] font-semibold text-[#4F2987] dark:text-[#E4C981]">
                                  {offer.discount_label}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveListing(null);
                                  openOffers({ category: offer.category });
                                }}
                                className="min-h-[34px] px-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-[11px] font-bold whitespace-nowrap cursor-pointer shrink-0"
                              >
                                {t.directory.viewOffers}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Dates */}
                    {(activeListing.created_at || activeListing.updated_at) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 border-t border-[#EFEAF6] dark:border-[#2A2040] text-[11px] text-[#6D6282] dark:text-[#ACA0C3]">
                        {activeListing.created_at && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>
                              {t.directory.createdAt}:{' '}
                              {new Date(activeListing.created_at).toLocaleDateString(
                                lang === 'ar' ? 'ar-SY' : 'en-US'
                              )}
                            </span>
                          </span>
                        )}
                        {activeListing.updated_at && (
                          <span>
                            {t.directory.updatedAt}:{' '}
                            {new Date(activeListing.updated_at).toLocaleDateString(
                              lang === 'ar' ? 'ar-SY' : 'en-US'
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
