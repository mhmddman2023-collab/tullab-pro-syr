import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  FlaskConical,
  Globe,
  GraduationCap,
  MapPin,
  Phone,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SYRIAN_GOVERNORATES } from '../data/syriaReference';
import { clearDirectoryCache, fetchDirectoryListings } from '../services/dataService';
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
import { ListingDetailsView } from '../components/directory/ListingDetailsView';
import {
  ImageGallerySlider,
  collectBusinessImages,
  collectUniversityImages,
} from '../components/common/ImageGallerySlider';
import type { DirectoryListing, Governorate, University } from '../types';

function normalizeGovLabel(value: string | null | undefined): string {
  return safeText(value).toLowerCase();
}

function BusinessUniversityCard({
  item,
  onSelect,
}: {
  item: DirectoryListing;
  onSelect: (listing: DirectoryListing) => void;
}) {
  const { t, lang } = useApp();

  const nameAr = safeText(item.name_ar);
  const nameEn = safeText(item.name_en);
  const title = (lang === 'ar' ? nameAr || nameEn : nameEn || nameAr) || t.directory.categories.universities;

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

  const galleryImages = collectBusinessImages(item);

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
        className="h-32 w-full bg-[#EFE9F9] dark:bg-[#241A38] flex items-center justify-center"
        fallback={
          <GraduationCap className="w-10 h-10 text-[#4F2987]/35 dark:text-[#E4C981]/35" />
        }
      />
      <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {isTestListing && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F3EEFB] dark:bg-[#2E2247] text-[#5B359A] dark:text-[#D8C5FA]">
                <FlaskConical className="w-3 h-3" />
                <span>{t.directory.testListingBadge}</span>
              </span>
            )}
            {item.is_verified && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] dark:bg-[#132E24] text-[#0F766E] dark:text-[#5EEAD4]">
                <BadgeCheck className="w-3 h-3" />
                <span>{t.directory.verifiedBadge}</span>
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] leading-snug">
            {title}
          </h3>
          {desc && (
            <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] line-clamp-2 leading-relaxed">
              {desc}
            </p>
          )}
        </div>
        <div className="space-y-1.5 pt-2 border-t border-[#F0ECF7] dark:border-[#281F3D] text-xs text-[#5C5172] dark:text-[#B8AECB]">
          {(govName || address) && (
            <div className="flex items-center gap-1.5 min-w-0">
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
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#4F2987] dark:text-[#E4C981] hover:underline"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span dir="ltr">{phoneText}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

export function UniversitiesPage() {
  const {
    t,
    lang,
    navigate,
    governorates,
    universities,
    faculties,
    referenceDataError,
    referenceDataLoading,
    refreshReferenceData,
    universitiesIntent,
    clearUniversitiesIntent,
  } = useApp();
  const [selectedGov, setSelectedGov] = useState<string>(universitiesIntent?.governorateId ?? 'all');
  const [search, setSearch] = useState(universitiesIntent?.searchQuery ?? '');
  const [businessUniversities, setBusinessUniversities] = useState<DirectoryListing[]>([]);
  const [bizUnisLoading, setBizUnisLoading] = useState(true);
  const [bizUnisError, setBizUnisError] = useState<string | null>(null);
  const [activeBusinessUni, setActiveBusinessUni] = useState<DirectoryListing | null>(null);
  const [activeInstitution, setActiveInstitution] = useState<University | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadBusinessUniversities = useCallback(async (forceRefresh = false) => {
    setBizUnisLoading(true);
    setBizUnisError(null);
    try {
      const { listings } = await fetchDirectoryListings({
        category: 'universities',
        includeInactive: false,
        throwOnError: true,
        forceRefresh,
      });
      if (!mountedRef.current) return;
      setBusinessUniversities(listings.filter((item) => item.is_active === true));
    } catch (err) {
      if (!mountedRef.current) return;
      console.error('[universities-page] businesses(universities) load failed:', err);
      setBizUnisError(toUserFriendlyError(err, lang));
    } finally {
      if (mountedRef.current) setBizUnisLoading(false);
    }
  }, [lang]);

  useEffect(() => {
    void loadBusinessUniversities();
  }, [loadBusinessUniversities]);

  useEffect(() => {
    if (!universitiesIntent) return;
    if (universitiesIntent.governorateId) {
      setSelectedGov(universitiesIntent.governorateId);
    }
    if (typeof universitiesIntent.searchQuery === 'string') {
      setSearch(universitiesIntent.searchQuery);
    }
    clearUniversitiesIntent();
  }, [universitiesIntent, clearUniversitiesIntent]);

  // Bridge static fallback governorate IDs (e.g., 'gov-dm') to live DB governorate UUIDs by name/code
  const staticGovById = useMemo(() => {
    const map = new Map<string, { ar: string; en: string; code: string }>();
    for (const g of SYRIAN_GOVERNORATES) {
      map.set(g.id, { ar: g.name_ar, en: g.name_en, code: g.code });
    }
    return map;
  }, []);

  const govById = useMemo(() => {
    const map = new Map<string, { ar: string; en: string; code: string }>();
    for (const g of governorates) {
      map.set(g.id, { ar: g.name_ar, en: g.name_en, code: g.code });
    }
    return map;
  }, [governorates]);

  const selectedGovMeta = selectedGov !== 'all' ? govById.get(selectedGov) ?? null : null;

  const matchesSelectedGov = useCallback(
    (uniGovId: string | null | undefined, isVirtual?: boolean): boolean => {
      if (selectedGov === 'all' || isVirtual) return true;
      if (!uniGovId) return false;
      if (uniGovId === selectedGov) return true;
      if (!selectedGovMeta) return false;
      const staticMeta = staticGovById.get(uniGovId);
      if (!staticMeta) return false;
      return (
        normalizeGovLabel(staticMeta.ar) === normalizeGovLabel(selectedGovMeta.ar) ||
        normalizeGovLabel(staticMeta.en) === normalizeGovLabel(selectedGovMeta.en) ||
        normalizeGovLabel(staticMeta.code) === normalizeGovLabel(selectedGovMeta.code)
      );
    },
    [selectedGov, selectedGovMeta, staticGovById]
  );

  const filteredInstitutions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return universities.filter((u) => {
      if (!matchesSelectedGov(u.governorate_id, u.is_virtual)) {
        return false;
      }
      if (!q) return true;
      return (
        u.name_ar.toLowerCase().includes(q) ||
        u.name_en.toLowerCase().includes(q) ||
        u.code.toLowerCase().includes(q)
      );
    });
  }, [universities, matchesSelectedGov, search]);

  const filteredBusinessUniversities = useMemo(() => {
    const q = search.trim().toLowerCase();
    const seenNames = new Set(
      universities.flatMap((u) => [normalizeGovLabel(u.name_ar), normalizeGovLabel(u.name_en)]).filter(Boolean)
    );
    return businessUniversities.filter((b) => {
      if (selectedGov !== 'all' && b.governorate_id !== selectedGov) return false;
      const nameAr = normalizeGovLabel(b.name_ar);
      const nameEn = normalizeGovLabel(b.name_en);
      if (universities.some((u) => !u.id.startsWith('uni-')) && (seenNames.has(nameAr) || (nameEn && seenNames.has(nameEn)))) {
        return false;
      }
      if (!q) return true;
      return [b.name_ar, b.name_en, b.description_ar, b.description_en, b.address_ar, b.address_en]
        .filter(Boolean)
        .some((field) => field!.toLowerCase().includes(q));
    });
  }, [businessUniversities, universities, selectedGov, search]);

  const handleRefreshAll = async () => {
    clearDirectoryCache();
    await Promise.all([refreshReferenceData(), loadBusinessUniversities(true)]);
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => navigate('directory')}
            aria-label={t.common.back}
            className="w-10 h-10 rounded-xl tp-glass-btn flex items-center justify-center hover:border-[#4F2987] cursor-pointer shrink-0 mt-0.5 transition-all"
          >
            <ArrowRight className="w-5 h-5 ltr:rotate-180" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
              {t.universities.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1">
              {t.universities.subtitle}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleRefreshAll()}
          disabled={referenceDataLoading || bizUnisLoading}
          aria-label={t.common.retry}
          className="min-h-[38px] px-3 rounded-xl tp-glass-btn hover:border-[#4F2987] text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0 transition-all"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${referenceDataLoading || bizUnisLoading ? 'animate-spin' : ''}`} />
          <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {(referenceDataError || bizUnisError) && (
        <div className="rounded-2xl bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#5C2333] p-3.5 flex items-center justify-between gap-3 text-xs text-[#9F1239] dark:text-[#FDA4AF]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {bizUnisError ||
                (lang === 'ar'
                  ? 'تعذر تحديث قائمة الجامعات حالياً؛ يتم عرض البيانات المحفوظة.'
                  : 'Could not refresh universities right now; showing saved data.')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            className="font-bold underline shrink-0 cursor-pointer"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Governorates Selector */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.universities.governoratesHeading}
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedGov('all')}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              selectedGov === 'all'
                ? 'bg-[#4F2987] text-white'
                : 'bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] text-[#4E4364] dark:text-[#C5BCD9] hover:border-[#4F2987]/50'
            }`}
          >
            {t.universities.allGovernorates}
          </button>
          {governorates.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGov(g.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                selectedGov === g.id
                  ? 'bg-[#4F2987] text-white'
                  : 'bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] text-[#4E4364] dark:text-[#C5BCD9] hover:border-[#4F2987]/50'
              }`}
            >
              {lang === 'ar' ? g.name_ar : g.name_en}
            </button>
          ))}
        </div>
      </section>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#6D6282] dark:text-[#ACA0C3] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.universities.searchPlaceholder}
          className="w-full min-h-[46px] ps-10 pe-4 rounded-2xl tp-glass text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
        />
      </div>

      {/* Live Universities from public.businesses (category = 'universities') */}
      {filteredBusinessUniversities.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {lang === 'ar' ? 'الجامعات المسجلة في الدليل' : 'Listed Universities'} ({filteredBusinessUniversities.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredBusinessUniversities.map((item) => (
              <BusinessUniversityCard
                key={item.id}
                item={item}
                onSelect={setActiveBusinessUni}
              />
            ))}
          </div>
        </section>
      )}

      {/* Institutions Grid (public.universities or static fallback reference list) */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.universities.institutionsHeading} ({filteredInstitutions.length})
        </h2>

        {filteredInstitutions.length === 0 ? (
          <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 border border-[#E7E2F1] dark:border-[#2C2244] text-center text-sm text-[#5C5172] dark:text-[#B8AECB]">
            {t.universities.noResults}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredInstitutions.map((uni) => {
              const gov = uni.governorate_id
                ? govById.get(uni.governorate_id) ?? staticGovById.get(uni.governorate_id)
                : null;
              const facCount = faculties.filter((f) => f.university_id === uni.id).length;
              const uniTitle = lang === 'ar' ? uni.name_ar : uni.name_en || uni.name_ar;
              const uniImages = collectUniversityImages(uni);
              const safeMaps = resolveBusinessMapsUrl(uni);
              const safeWebsite = resolveBusinessWebsiteUrl(uni);
              return (
                <div
                  key={uni.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveInstitution(uni)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveInstitution(uni);
                    }
                  }}
                  className="text-start tp-glass-card rounded-3xl overflow-hidden hover:border-[#4F2987]/50 transition-all hover:-translate-y-0.5 cursor-pointer flex flex-col"
                >
                  <ImageGallerySlider
                    images={uniImages}
                    alt={uniTitle}
                    className="h-32 w-full bg-[#EFE9F9] dark:bg-[#241A38] flex items-center justify-center"
                    fallback={
                      uni.is_virtual ? (
                        <Globe className="w-10 h-10 text-[#4F2987]/35 dark:text-[#E4C981]/35" />
                      ) : (
                        <GraduationCap className="w-10 h-10 text-[#4F2987]/35 dark:text-[#E4C981]/35" />
                      )
                    }
                  />
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] leading-snug">
                        {uniTitle}
                      </h3>
                      <p className="text-xs text-[#6D6282] dark:text-[#ACA0C3] mt-0.5">
                        {t.universities.types[uni.institution_type]}
                      </p>
                    </div>
                    <div className="space-y-2.5 pt-2 border-t border-[#F0ECF7] dark:border-[#281F3D]">
                      <div className="flex items-center justify-between text-xs text-[#5C5172] dark:text-[#B8AECB]">
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <MapPin className="w-3.5 h-3.5 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
                          <span className="truncate">
                            {uni.is_virtual
                              ? lang === 'ar'
                                ? 'تعليم عن بُعد'
                                : 'Online'
                              : gov
                                ? lang === 'ar'
                                  ? gov.ar
                                  : gov.en
                                : '—'}
                          </span>
                        </span>
                        {facCount > 0 && (
                          <span className="tabular-nums shrink-0">
                            {facCount} {t.universities.facultiesCount}
                          </span>
                        )}
                      </div>
                      {(safeMaps || safeWebsite) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {safeMaps && (
                            <a
                              href={safeMaps}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="min-h-[34px] px-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span>{t.directory.openMap}</span>
                            </a>
                          )}
                          {safeWebsite && (
                            <a
                              href={safeWebsite}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="min-h-[34px] px-3 rounded-xl tp-glass-btn hover:border-[#4F2987] text-[#1A1328] dark:text-[#F4EFFB] text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Globe className="w-3.5 h-3.5 shrink-0" />
                              <span>{t.directory.website}</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {activeBusinessUni && (
        <BusinessDetailsModal
          listing={activeBusinessUni}
          categoryLabel={t.directory.categories.universities}
          CategoryIcon={GraduationCap}
          onClose={() => setActiveBusinessUni(null)}
        />
      )}

      {activeInstitution && (
        <ListingDetailsView
          kind="university"
          university={activeInstitution}
          governorateName={
            activeInstitution.is_virtual
              ? lang === 'ar'
                ? 'تعليم عن بُعد'
                : 'Online'
              : (() => {
                  const gov = activeInstitution.governorate_id
                    ? govById.get(activeInstitution.governorate_id) ??
                      staticGovById.get(activeInstitution.governorate_id)
                    : null;
                  return gov ? (lang === 'ar' ? gov.ar : gov.en) : '';
                })()
          }
          typeLabel={t.universities.types[activeInstitution.institution_type]}
          faculties={faculties.filter((f) => f.university_id === activeInstitution.id)}
          onClose={() => setActiveInstitution(null)}
        />
      )}
    </div>
  );
}
