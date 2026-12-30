import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  FlaskConical,
  Globe,
  GraduationCap,
  Heart,
  MapPin,
  MessageCircle,
  Phone,
  Store,
  Tag,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { normalizeWhatsappUrl } from '../../services/dataService';
import {
  isValidSafeUrl,
  resolveBusinessMapsUrl,
  resolveBusinessWebsiteUrl,
} from '../../lib/errors';
import { parseBusinessOpeningHours } from '../../lib/openingHours';
import {
  ImageGallerySlider,
  collectBusinessImages,
  collectOfferImages,
  collectUniversityImages,
} from '../common/ImageGallerySlider';
import type {
  Business,
  DirectoryBusinessCategory,
  DirectoryListing,
  Faculty,
  Governorate,
  Language,
  Offer,
  University,
} from '../../types';

export function safeText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

export function getSafeGovernorateName(
  gov: Governorate | Governorate[] | null | undefined,
  lang: Language
): string {
  const normalized = Array.isArray(gov) ? gov[0] : gov;
  if (!normalized || typeof normalized !== 'object') return '';
  const nameAr = safeText(normalized.name_ar);
  const nameEn = safeText(normalized.name_en);
  return lang === 'ar' ? nameAr || nameEn : nameEn || nameAr;
}

export function formatSafeDate(value: unknown, lang: Language): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  try {
    return parsed.toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US');
  } catch {
    return null;
  }
}

export function getCoordsMapUrl(lat: unknown, lng: unknown): string | null {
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

export type ListingDetailsViewProps =
  | {
      kind: 'business';
      listing: DirectoryListing;
      categoryLabel: string;
      CategoryIcon?: React.ComponentType<{ className?: string }>;
      onClose: () => void;
    }
  | {
      kind: 'offer';
      offer: Offer;
      isFavorite?: boolean;
      onToggleFavorite?: (offerId: string) => void;
      onOpenBusiness?: (businessId: string, category: DirectoryBusinessCategory) => void;
      onClose: () => void;
    }
  | {
      kind: 'university';
      university: University;
      governorateName: string;
      typeLabel: string;
      faculties: Faculty[];
      onClose: () => void;
    };

function extractSocialEntries(
  business: Partial<Business> | null | undefined
): Array<{ key: string; label: string; url: string }> {
  const socialEntries: Array<{ key: string; label: string; url: string }> = [];
  if (
    !business?.social_links ||
    typeof business.social_links !== 'object' ||
    Array.isArray(business.social_links)
  ) {
    return socialEntries;
  }
  const s = business.social_links;
  if (isValidSafeUrl(s.instagram)) {
    socialEntries.push({ key: 'instagram', label: 'Instagram', url: safeText(s.instagram) });
  }
  if (isValidSafeUrl(s.facebook)) {
    socialEntries.push({ key: 'facebook', label: 'Facebook', url: safeText(s.facebook) });
  }
  if (isValidSafeUrl(s.telegram)) {
    socialEntries.push({ key: 'telegram', label: 'Telegram', url: safeText(s.telegram) });
  }
  if (isValidSafeUrl(s.tiktok)) {
    socialEntries.push({ key: 'tiktok', label: 'TikTok', url: safeText(s.tiktok) });
  }
  return socialEntries;
}

export function ListingDetailsView(props: ListingDetailsViewProps) {
  const { t, lang, openOffers } = useApp();

  const { onClose } = props;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  // Derive normalized view model per kind
  let topBarTitle = '';
  let title = '';
  let subtitle = '';
  let description = '';
  let addressLine = '';
  let govName = '';
  let galleryImages: string[] = [];
  let HeroIcon: React.ComponentType<{ className?: string }> = Store;
  let phoneText = '';
  let safeWhatsapp: string | null = null;
  let safeMaps: string | null = null;
  let safeWebsite: string | null = null;
  let rawOpeningHours: unknown = null;
  let socialEntries: Array<{ key: string; label: string; url: string }> = [];
  let createdAt: string | null = null;
  let updatedAt: string | null = null;
  let isVerified: boolean | null = null;
  let isTestListing = false;

  if (props.kind === 'business') {
    const { listing, categoryLabel, CategoryIcon = Store } = props;
    topBarTitle = categoryLabel;
    HeroIcon = CategoryIcon;

    const nameAr = safeText(listing.name_ar);
    const nameEn = safeText(listing.name_en);
    title = (lang === 'ar' ? nameAr || nameEn : nameEn || nameAr) || categoryLabel;

    const descAr = safeText(listing.description_ar);
    const descEn = safeText(listing.description_en);
    description = lang === 'ar' ? descAr || descEn : descEn || descAr;

    const addrAr = safeText(listing.address_ar);
    const addrEn = safeText(listing.address_en);
    addressLine = lang === 'ar' ? addrAr || addrEn : addrEn || addrAr;

    govName = getSafeGovernorateName(
      listing.governorate as Governorate | Governorate[] | null | undefined,
      lang
    );

    galleryImages = collectBusinessImages(listing);

    phoneText = safeText(listing.phone);
    const waHref = normalizeWhatsappUrl(listing.whatsapp_url);
    safeWhatsapp = waHref && isValidSafeUrl(waHref) ? waHref : null;
    safeMaps = resolveBusinessMapsUrl(listing);
    safeWebsite = resolveBusinessWebsiteUrl(listing);
    rawOpeningHours = listing.opening_hours;
    socialEntries = extractSocialEntries(listing);
    createdAt = formatSafeDate(listing.created_at, lang);
    updatedAt = formatSafeDate(listing.updated_at, lang);
    isVerified = Boolean(listing.is_verified);
    isTestListing = nameAr.includes('تجربة');
  } else if (props.kind === 'offer') {
    const { offer } = props;
    topBarTitle = t.offers.categories[offer.category] ?? t.nav.offers;
    HeroIcon = Tag;

    const titleAr = safeText(offer.title_ar);
    const titleEn = safeText(offer.title_en);
    title = (lang === 'ar' ? titleAr || titleEn : titleEn || titleAr) || topBarTitle;

    const bizNameAr = safeText(offer.business?.name_ar);
    const bizNameEn = safeText(offer.business?.name_en);
    subtitle = lang === 'ar' ? bizNameAr || bizNameEn : bizNameEn || bizNameAr;

    const descAr = safeText(offer.description_ar);
    const descEn = safeText(offer.description_en);
    description = lang === 'ar' ? descAr || descEn : descEn || descAr;

    const addrAr = safeText(offer.address_ar) || safeText(offer.business?.address_ar);
    const addrEn = safeText(offer.business?.address_en);
    addressLine = lang === 'ar' ? addrAr || addrEn : addrEn || addrAr;

    govName = getSafeGovernorateName(
      offer.governorate as Governorate | Governorate[] | null | undefined,
      lang
    );

    galleryImages = collectOfferImages(offer);

    const rawBiz = Array.isArray(offer.business) ? offer.business[0] : offer.business;
    if (rawBiz) {
      phoneText = safeText(rawBiz.phone);
      const waHref = normalizeWhatsappUrl(rawBiz.whatsapp_url);
      safeWhatsapp = waHref && isValidSafeUrl(waHref) ? waHref : null;
      safeMaps = resolveBusinessMapsUrl(rawBiz) || resolveBusinessMapsUrl(offer);
      safeWebsite = resolveBusinessWebsiteUrl(rawBiz);
      rawOpeningHours = rawBiz.opening_hours;
      socialEntries = extractSocialEntries(rawBiz);
    } else {
      safeMaps = resolveBusinessMapsUrl(offer);
    }
  } else {
    const { university, governorateName, typeLabel } = props;
    topBarTitle = t.nav.universities;
    HeroIcon = GraduationCap;

    const nameAr = safeText(university.name_ar);
    const nameEn = safeText(university.name_en);
    title = (lang === 'ar' ? nameAr || nameEn : nameEn || nameAr) || t.nav.universities;
    subtitle = typeLabel;
    govName = safeText(governorateName);
    galleryImages = collectUniversityImages(university);
    safeMaps = resolveBusinessMapsUrl(university);
    safeWebsite = resolveBusinessWebsiteUrl(university);
  }

  const hoursSchedule = parseBusinessOpeningHours(rawOpeningHours, lang);

  const telHref = phoneText ? phoneText.replace(/[^\d+]/g, '') : '';
  const actionCount =
    (phoneText && telHref ? 1 : 0) +
    (safeWhatsapp ? 1 : 0) +
    (safeMaps ? 1 : 0) +
    (safeWebsite ? 1 : 0);
  const hasActionButtons = actionCount > 0;

  const pageNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[80] bg-[#F6F5F9] dark:bg-[#0D0A14] tp-lattice-bg overflow-y-auto"
    >
      {/* Sticky Glass Top Bar */}
      <header className="sticky top-0 z-20 tp-glass-bar border-b border-[#E7E2F1]/85 dark:border-[#2F2448]/85">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label={t.common.back}
              className="w-10 h-10 rounded-full tp-glass-btn flex items-center justify-center text-[#3D1F69] dark:text-[#E4C981] hover:border-[#4F2987] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <ArrowRight className="w-5 h-5 ltr:rotate-180" />
            </button>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#4F2987] dark:text-[#E4C981] truncate">
                {topBarTitle}
              </div>
              <div className="text-sm font-extrabold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                {title}
              </div>
            </div>
          </div>

          {props.kind === 'offer' && props.onToggleFavorite && (
            <button
              type="button"
              onClick={() => props.onToggleFavorite?.(props.offer.id)}
              aria-label={
                props.isFavorite ? t.offers.removeFromFavorites : t.offers.saveToFavorites
              }
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 border ${
                props.isFavorite
                  ? 'bg-[#FDF2F4] dark:bg-[#3A1622] border-[#F5CBD4] dark:border-[#5C2333] text-[#B91C47] dark:text-[#FDA4AF]'
                  : 'tp-glass-btn text-[#4E4364] dark:text-[#DFD8EB] hover:text-[#4F2987]'
              }`}
            >
              <Heart className={`w-[18px] h-[18px] ${props.isFavorite ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-0 sm:px-6 pb-16 sm:pt-5 space-y-4 animate-fade-up">
        {/* Prominent Cover Image / Swipeable Gallery / Graceful Placeholder */}
        <ImageGallerySlider
          images={galleryImages}
          alt={title}
          eager
          dotsClassName="bottom-4"
          className="w-full h-64 sm:h-80 sm:rounded-3xl bg-gradient-to-br from-[#3D1F69] via-[#4F2987] to-[#21103A] flex items-center justify-center shadow-[0_12px_32px_rgba(33,16,58,0.16)]"
          fallback={
            <div className="flex flex-col items-center gap-2 text-white/75">
              <div className="w-16 h-16 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center backdrop-blur-sm">
                <HeroIcon className="w-8 h-8 text-[#E4C981]" />
              </div>
              <span className="text-xs font-semibold text-white/80">{topBarTitle}</span>
            </div>
          }
        >
          {/* Subtle bottom gradient for polish */}
          {galleryImages.length > 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#1A0E30]/55 to-transparent" />
          )}

          {/* Discount highlight on offer hero */}
          {props.kind === 'offer' && safeText(props.offer.discount_label) && (
            <div className="absolute bottom-4 end-4 z-10 px-3.5 py-2 rounded-2xl bg-[#E4C981] text-[#21103A] font-extrabold text-sm shadow-lg">
              {safeText(props.offer.discount_label)}
            </div>
          )}
        </ImageGallerySlider>

        {/* Main Information Container */}
        <div className="px-4 sm:px-0 space-y-4">
          <section className="tp-glass-strong rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#4F2987] dark:text-[#E4C981]">
                <span>{topBarTitle}</span>
                {subtitle && (
                  <>
                    <span aria-hidden="true" className="opacity-45">
                      ·
                    </span>
                    <span className="text-[#3D1F69] dark:text-[#DFD8EB]">{subtitle}</span>
                  </>
                )}
                {isTestListing && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#F3EEFB] dark:bg-[#2E2247] text-[#5B359A] dark:text-[#D8C5FA]">
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>{t.directory.testListingBadge}</span>
                  </span>
                )}
                {isVerified === true && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#ECFDF5] dark:bg-[#132E24] text-[#0F766E] dark:text-[#5EEAD4]">
                    <BadgeCheck className="w-3.5 h-3.5" />
                    <span>{t.directory.verifiedBadge}</span>
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB] leading-snug">
                {title}
              </h1>
            </div>

            {description && (
              <p className="text-sm sm:text-[15px] text-[#3F3554] dark:text-[#D0C7E2] leading-relaxed whitespace-pre-line">
                {description}
              </p>
            )}

            {(govName || addressLine) && (
              <div className="flex items-start gap-2.5 text-sm text-[#4E4364] dark:text-[#C5BCD9] pt-3 border-t border-[#ECE7F4] dark:border-[#2C2244]">
                <MapPin className="w-4 h-4 shrink-0 text-[#4F2987] dark:text-[#E4C981] mt-1" />
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {t.directory.address}
                  </div>
                  <div className="leading-relaxed">
                    {govName}
                    {govName && addressLine ? ' · ' : ''}
                    {addressLine}
                  </div>
                </div>
              </div>
            )}

            {/* Offer-specific redemption & validity details */}
            {props.kind === 'offer' && (
              <div className="space-y-3 pt-3 border-t border-[#ECE7F4] dark:border-[#2C2244]">
                {safeText(
                  lang === 'ar'
                    ? props.offer.how_to_redeem_ar
                    : props.offer.how_to_redeem_en || props.offer.how_to_redeem_ar
                ) && (
                  <div className="rounded-2xl bg-[#F6F2FC] dark:bg-[#221A34] border border-[#E5DAF5] dark:border-[#362851] p-4">
                    <div className="text-xs font-extrabold text-[#4F2987] dark:text-[#E4C981] mb-1">
                      {t.offers.howToRedeem}
                    </div>
                    <p className="text-xs sm:text-sm text-[#3F3554] dark:text-[#D0C7E2] leading-relaxed">
                      {lang === 'ar'
                        ? safeText(props.offer.how_to_redeem_ar)
                        : safeText(props.offer.how_to_redeem_en) ||
                          safeText(props.offer.how_to_redeem_ar)}
                    </p>
                  </div>
                )}

                {(props.offer.starts_at || props.offer.ends_at) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB]">
                    <Calendar className="w-4 h-4 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
                    <span>
                      {props.offer.starts_at
                        ? `${t.offers.startsAt}: ${formatSafeDate(props.offer.starts_at, lang) ?? ''}`
                        : ''}
                      {props.offer.starts_at && props.offer.ends_at ? ' · ' : ''}
                      {props.offer.ends_at
                        ? `${t.offers.endsAt}: ${formatSafeDate(props.offer.ends_at, lang) ?? ''}`
                        : ''}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons: rendered ONLY when valid data exists */}
            {hasActionButtons && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-[#ECE7F4] dark:border-[#2C2244]">
                {phoneText && telHref && (
                  <a
                    href={`tel:${telHref}`}
                    className="min-h-[46px] px-4 rounded-2xl bg-[#F4EFFB] dark:bg-[#271D3D] hover:bg-[#E7DDF7] dark:hover:bg-[#33264F] border border-[#E2D6F5] dark:border-[#3A2C59] text-[#3D1F69] dark:text-[#E4C981] text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span dir="ltr">{phoneText}</span>
                  </a>
                )}
                {safeWhatsapp && (
                  <a
                    href={safeWhatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-4 rounded-2xl bg-[#ECFDF5] dark:bg-[#132E24] hover:bg-[#D1FAE5] dark:hover:bg-[#1A3F32] border border-[#A7F3D0] dark:border-[#1E4B3B] text-[#047857] dark:text-[#6EE7B7] text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>{t.directory.whatsapp}</span>
                  </a>
                )}
                {safeMaps && (
                  <a
                    href={safeMaps}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`min-h-[46px] px-4 rounded-2xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(79,41,135,0.28)] transition-all active:scale-[0.98] ${
                      actionCount % 2 === 1 ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <MapPin className="w-4 h-4 shrink-0" />
                    <span>{t.directory.openMap}</span>
                  </a>
                )}
                {safeWebsite && (
                  <a
                    href={safeWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`min-h-[46px] px-4 rounded-2xl tp-glass-btn hover:border-[#4F2987] text-[#1A1328] dark:text-[#F4EFFB] text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-[0.98] ${
                      actionCount === 1 ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                    <span>{t.directory.website}</span>
                  </a>
                )}
              </div>
            )}

            {/* Offer favorite CTA button */}
            {props.kind === 'offer' && props.onToggleFavorite && (
              <button
                type="button"
                onClick={() => props.onToggleFavorite?.(props.offer.id)}
                className={`w-full min-h-[48px] rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.99] ${
                  props.isFavorite
                    ? 'bg-[#FDF2F4] dark:bg-[#3A1622] border border-[#F5CBD4] dark:border-[#5C2333] text-[#B91C47] dark:text-[#FDA4AF]'
                    : 'bg-[#4F2987] hover:bg-[#3D1F69] text-white shadow-[0_8px_20px_rgba(79,41,135,0.24)]'
                }`}
              >
                <Heart className={`w-4 h-4 ${props.isFavorite ? 'fill-current' : ''}`} />
                <span>
                  {props.isFavorite ? t.offers.removeFromFavorites : t.offers.saveToFavorites}
                </span>
              </button>
            )}

            {/* View related business link when viewing an offer */}
            {props.kind === 'offer' &&
              props.offer.business &&
              props.onOpenBusiness &&
              props.offer.business.id && (
                <button
                  type="button"
                  onClick={() => {
                    const biz = props.offer.business!;
                    props.onClose();
                    props.onOpenBusiness?.(biz.id, biz.category);
                  }}
                  className="w-full min-h-[44px] rounded-2xl tp-glass-btn hover:border-[#4F2987] text-[#4F2987] dark:text-[#E4C981] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <Building2 className="w-4 h-4" />
                  <span>
                    {lang === 'ar'
                      ? `عرض صفحة ${safeText(props.offer.business.name_ar) || safeText(props.offer.business.name_en)}`
                      : `View ${safeText(props.offer.business.name_en) || safeText(props.offer.business.name_ar)}`}
                  </span>
                </button>
              )}

            {/* Social links */}
            {socialEntries.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-[#ECE7F4] dark:border-[#2C2244]">
                <div className="text-xs font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {t.directory.socialLinks}
                </div>
                <div className="flex flex-wrap gap-2">
                  {socialEntries.map((entry) => (
                    <a
                      key={entry.key}
                      href={entry.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#F4EFFB] dark:bg-[#271D3D] hover:bg-[#E7DDF7] dark:hover:bg-[#33264F] text-[#4F2987] dark:text-[#E4C981] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>{entry.label}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Weekly opening hours (all 7 days in order) */}
          {hoursSchedule.hasAnyHours && (
            <section
              aria-label={t.directory.openingHours}
              className="tp-glass-card rounded-3xl p-5 sm:p-6 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
                <Clock className="w-4 h-4 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
                <span>{t.directory.openingHours}</span>
              </div>

              <div className="divide-y divide-[#ECE7F4] dark:divide-[#2C2244] rounded-2xl border border-[#E5DAF5] dark:border-[#362851] bg-[#FAF8FE]/80 dark:bg-[#1E162E]/70 overflow-hidden">
                {hoursSchedule.days.map((day) => (
                  <div
                    key={day.key}
                    className={`px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm ${
                      day.isToday
                        ? 'bg-[#F1E9FC] dark:bg-[#2C1F47] font-bold text-[#3D1F69] dark:text-[#E4C981]'
                        : 'text-[#3F3554] dark:text-[#D0C7E2]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 shrink-0">
                      <span
                        className={
                          day.isToday
                            ? 'font-extrabold text-[#3D1F69] dark:text-[#E4C981]'
                            : 'font-semibold text-[#1A1328] dark:text-[#F4EFFB]'
                        }
                      >
                        {day.label}
                      </span>
                      {day.isToday && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#4F2987] text-white dark:bg-[#E4C981] dark:text-[#21103A]">
                          {t.directory.todayBadge}
                        </span>
                      )}
                    </div>

                    {day.status === 'open' ? (
                      <div className="flex flex-col items-end gap-0.5 text-end min-w-0">
                        {day.ranges.map((range, idx) => (
                          <span
                            key={idx}
                            dir="ltr"
                            className="tabular-nums font-medium whitespace-nowrap"
                          >
                            {range}
                          </span>
                        ))}
                      </div>
                    ) : day.status === 'closed' ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FDF2F4] dark:bg-[#3A1622] text-[#B91C47] dark:text-[#FDA4AF] whitespace-nowrap">
                        {t.directory.closed}
                      </span>
                    ) : (
                      <span className="text-[11px] sm:text-xs font-medium text-[#7B7090] dark:text-[#9D92B4] whitespace-nowrap">
                        {t.directory.hoursNotSpecified}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Linked offers for business listings */}
          {props.kind === 'business' &&
            Array.isArray(props.listing.linkedOffers) &&
            props.listing.linkedOffers.filter((o) => o && typeof o === 'object' && o.id).length >
              0 && (
              <section className="tp-glass-card rounded-3xl p-5 space-y-3">
                <div className="text-sm font-extrabold text-[#1A1328] dark:text-[#F4EFFB] flex items-center gap-2">
                  <Tag className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />
                  <span>{t.directory.linkedOffersTitle}</span>
                </div>
                <div className="space-y-2.5">
                  {props.listing.linkedOffers
                    .filter((o) => o && typeof o === 'object' && o.id)
                    .map((offer) => {
                      const offerTitleAr = safeText(offer.title_ar);
                      const offerTitleEn = safeText(offer.title_en);
                      const offerTitle =
                        lang === 'ar'
                          ? offerTitleAr || offerTitleEn
                          : offerTitleEn || offerTitleAr;
                      return (
                        <div
                          key={offer.id}
                          className="rounded-2xl bg-[#F8F5FD] dark:bg-[#231A35] border border-[#E5DAF5] dark:border-[#362851] p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                              {offerTitle}
                            </div>
                            <div className="text-xs font-semibold text-[#4F2987] dark:text-[#E4C981]">
                              {safeText(offer.discount_label)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              openOffers({ category: offer.category });
                            }}
                            className="min-h-[36px] px-3.5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                          >
                            {t.directory.viewOffers}
                          </button>
                        </div>
                      );
                    })}
                </div>
              </section>
            )}

          {/* Faculties list for reference university details */}
          {props.kind === 'university' && (
            <section className="tp-glass-card rounded-3xl p-5 space-y-3">
              <div className="text-sm font-extrabold text-[#1A1328] dark:text-[#F4EFFB] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />
                <span>{t.universities.facultiesCount}</span>
                <span className="text-xs font-semibold text-[#6D6282] dark:text-[#ACA0C3] tabular-nums">
                  ({props.faculties.length})
                </span>
              </div>
              {props.faculties.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {props.faculties.map((f) => (
                    <div
                      key={f.id}
                      className="px-3.5 py-2.5 rounded-xl bg-[#F6F2FC] dark:bg-[#221A34] border border-[#E5DAF5] dark:border-[#362851] text-xs sm:text-sm font-medium text-[#1A1328] dark:text-[#F4EFFB]"
                    >
                      {lang === 'ar' ? f.name_ar : f.name_en || f.name_ar}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-[#6D6282] dark:text-[#ACA0C3]">
                  {lang === 'ar'
                    ? 'لا توجد كليات مضافة حالياً لهذه المؤسسة.'
                    : 'No faculties listed yet for this institution.'}
                </p>
              )}
            </section>
          )}

          {/* Timestamps */}
          {(createdAt || updatedAt) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-[#6D6282] dark:text-[#ACA0C3]">
              {createdAt && (
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>
                    {t.directory.createdAt}: {createdAt}
                  </span>
                </span>
              )}
              {updatedAt && (
                <span>
                  {t.directory.updatedAt}: {updatedAt}
                </span>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );

  return createPortal(pageNode, document.body);
}
