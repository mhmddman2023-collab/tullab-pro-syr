import { supabase } from '../lib/supabase';
import { ApiError, resolveBusinessMapsUrl, stripInvisibleUrlChars } from '../lib/errors';
import {
  SYRIAN_GOVERNORATES,
  SYRIAN_UNIVERSITIES,
  DEFAULT_FACULTIES,
} from '../data/syriaReference';
import type {
  ComplaintRecord,
  DifficultyLevel,
  DirectoryBusinessCategory,
  DirectoryListing,
  DirectoryOfferRef,
  DirectorySocialLinks,
  Faculty,
  Governorate,
  LectureRecord,
  NewsCategory,
  NewsItem,
  NotificationRecord,
  Offer,
  OfferCategory,
  PointsTransaction,
  Profile,
  QuizAttemptRecord,
  QuizQuestionRecord,
  QuizRecord,
  ReferralRecord,
  StudyAnalysisResult,
  University,
} from '../types';

type ReferenceDataPayload = {
  governorates: Governorate[];
  universities: University[];
  faculties: Faculty[];
  hasError?: boolean;
};

const REFERENCE_CACHE_TTL_MS = 60_000;
let referenceDataCache: { data: ReferenceDataPayload; expiresAt: number } | null = null;
let referenceDataInFlight: Promise<ReferenceDataPayload> | null = null;
let referenceDataCacheVersion = 0;
let lastGoodGovernorates: Governorate[] | null = null;
let lastGoodUniversities: University[] | null = null;
let lastGoodFaculties: Faculty[] | null = null;

export function clearReferenceDataCache(): void {
  // Mark stale instead of discarding so a failed refresh never wipes previously loaded live data.
  if (referenceDataCache) {
    referenceDataCache = { data: referenceDataCache.data, expiresAt: 0 };
  }
}

const UNIVERSITY_SELECT_WITH_MEDIA = '*, image_url, location_url, website_url';
const UNIVERSITY_SELECT_BASE = '*';
const UNIVERSITY_IMAGES_BUCKET = 'university-images';

function resolveUniversityImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = stripInvisibleUrlChars(raw);
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    return trimmed;
  }
  // Resolve relative object paths saved from the public `university-images` bucket
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/\s/.test(trimmed) && supabase) {
    const cleanPath = trimmed.replace(/^\/+/, '').replace(/^university-images\/+/, '');
    if (cleanPath && !cleanPath.includes('..')) {
      const { data } = supabase.storage.from(UNIVERSITY_IMAGES_BUCKET).getPublicUrl(cleanPath);
      if (data?.publicUrl) return data.publicUrl;
    }
  }
  return null;
}

export function normalizeUniversityRow(raw: Record<string, unknown>): University {
  const cleanOptionalString = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const cleaned = stripInvisibleUrlChars(value);
    return cleaned || null;
  };

  return {
    ...(raw as unknown as University),
    image_url: resolveUniversityImageUrl(raw.image_url),
    location_url: cleanOptionalString(raw.location_url),
    website_url: cleanOptionalString(raw.website_url),
  };
}

function isMissingUniversityMediaColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  return (
    isMissingColumnError(error) &&
    /(image_url|location_url|website_url)/i.test(error.message || '')
  );
}

export async function fetchReferenceData(options?: {
  forceRefresh?: boolean;
}): Promise<ReferenceDataPayload> {
  if (!options?.forceRefresh && referenceDataCache && referenceDataCache.expiresAt > Date.now()) {
    return referenceDataCache.data;
  }
  if (!options?.forceRefresh && referenceDataInFlight) return referenceDataInFlight;

  if (!supabase) {
    return {
      governorates: lastGoodGovernorates ?? SYRIAN_GOVERNORATES,
      universities: lastGoodUniversities ?? SYRIAN_UNIVERSITIES,
      faculties: lastGoodFaculties ?? DEFAULT_FACULTIES,
      hasError: false,
    };
  }

  const shouldTrackInFlight = !options?.forceRefresh;
  const requestVersion = ++referenceDataCacheVersion;
  const loader = (async (): Promise<ReferenceDataPayload> => {
    try {
      const fetchUniversitiesQuery = async () => {
        const res = await supabase!
          .from('universities')
          .select(UNIVERSITY_SELECT_WITH_MEDIA)
          .eq('is_active', true)
          .order('sort_order');
        if (res.error && isMissingUniversityMediaColumnError(res.error)) {
          return supabase!
            .from('universities')
            .select(UNIVERSITY_SELECT_BASE)
            .eq('is_active', true)
            .order('sort_order');
        }
        return res;
      };

      const [govRes, uniRes, facRes] = await Promise.all([
        supabase.from('governorates').select('*').eq('is_active', true).order('sort_order'),
        fetchUniversitiesQuery(),
        supabase.from('faculties').select('*').eq('is_active', true),
      ]);

      const normalizedUniversities =
        !uniRes.error && Array.isArray(uniRes.data)
          ? (uniRes.data as unknown as Record<string, unknown>[]).map(normalizeUniversityRow)
          : null;

      const nullPayload = Boolean(
        (!govRes.error && !govRes.data) ||
          (!uniRes.error && !uniRes.data) ||
          (!facRes.error && !facRes.data)
      );
      const unexpectedEmpty = Boolean(
        (!govRes.error && govRes.data?.length === 0 && lastGoodGovernorates && lastGoodGovernorates.length > 0) ||
          (!uniRes.error && uniRes.data?.length === 0 && lastGoodUniversities && lastGoodUniversities.length > 0) ||
          (!facRes.error && facRes.data?.length === 0 && lastGoodFaculties && lastGoodFaculties.length > 0)
      );
      const hasError = Boolean(
        govRes.error || uniRes.error || facRes.error || nullPayload || unexpectedEmpty
      );

      if (hasError) {
        console.error('[reference-data] refresh issue:', {
          nullPayload,
          unexpectedEmpty,
          governorates: govRes.error && {
            code: govRes.error.code,
            message: govRes.error.message,
            hint: govRes.error.hint,
          },
          universities: uniRes.error && {
            code: uniRes.error.code,
            message: uniRes.error.message,
            hint: uniRes.error.hint,
          },
          faculties: facRes.error && {
            code: facRes.error.code,
            message: facRes.error.message,
            hint: facRes.error.hint,
          },
        });
      }

      if (!govRes.error && govRes.data && govRes.data.length > 0) {
        lastGoodGovernorates = govRes.data as Governorate[];
      }
      if (normalizedUniversities && normalizedUniversities.length > 0) {
        lastGoodUniversities = normalizedUniversities;
      }
      if (!facRes.error && facRes.data && facRes.data.length > 0) {
        lastGoodFaculties = facRes.data as Faculty[];
      }

      const payload: ReferenceDataPayload = {
        governorates:
          !govRes.error && govRes.data && govRes.data.length > 0
            ? (govRes.data as Governorate[])
            : (lastGoodGovernorates ?? SYRIAN_GOVERNORATES),
        universities:
          normalizedUniversities && normalizedUniversities.length > 0
            ? normalizedUniversities
            : (lastGoodUniversities ?? SYRIAN_UNIVERSITIES),
        faculties:
          !facRes.error && facRes.data && facRes.data.length > 0
            ? (facRes.data as Faculty[])
            : (lastGoodFaculties ?? DEFAULT_FACULTIES),
        hasError,
      };
      // Only cache successful latest live responses so stale or errored payloads never win.
      if (!hasError && requestVersion === referenceDataCacheVersion) {
        referenceDataCache = { data: payload, expiresAt: Date.now() + REFERENCE_CACHE_TTL_MS };
      }
      return payload;
    } catch (err) {
      console.error('[reference-data] unexpected failure:', err);
      return {
        governorates: lastGoodGovernorates ?? SYRIAN_GOVERNORATES,
        universities: lastGoodUniversities ?? SYRIAN_UNIVERSITIES,
        faculties: lastGoodFaculties ?? DEFAULT_FACULTIES,
        hasError: true,
      };
    } finally {
      if (shouldTrackInFlight && requestVersion === referenceDataCacheVersion) {
        referenceDataInFlight = null;
      }
    }
  })();

  if (shouldTrackInFlight) {
    referenceDataInFlight = loader;
  }
  return loader;
}

const OFFERS_CACHE_TTL_MS = 30_000;
const offersCache = new Map<string, { data: Offer[]; expiresAt: number }>();
const offersInFlight = new Map<string, Promise<Offer[]>>();
const offersCacheVersion = new Map<string, number>();

export function clearOffersCache(): void {
  // Expire entries without deleting data so transient errors can fall back to last good snapshot.
  for (const [key, entry] of offersCache.entries()) {
    offersCache.set(key, { data: entry.data, expiresAt: 0 });
  }
}

export async function fetchApprovedOffers(filters?: {
  category?: OfferCategory | 'all';
  governorateId?: string | 'all';
  featuredOnly?: boolean;
  throwOnError?: boolean;
  forceRefresh?: boolean;
  preserveOnEmpty?: boolean;
}): Promise<Offer[]> {
  if (!supabase) {
    if (filters?.throwOnError) throw new Error('BACKEND_UNAVAILABLE');
    return [];
  }

  const cacheKey = `${filters?.category || 'all'}|${filters?.governorateId || 'all'}|${filters?.featuredOnly ? '1' : '0'}`;
  const cached = offersCache.get(cacheKey);
  if (!filters?.forceRefresh) {
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const existing = offersInFlight.get(cacheKey);
    if (existing) return existing;
  }

  const shouldTrackInFlight = !filters?.forceRefresh;
  const requestVersion = (offersCacheVersion.get(cacheKey) ?? 0) + 1;
  offersCacheVersion.set(cacheKey, requestVersion);
  const promise = (async () => {
    try {
      const nowIso = new Date().toISOString();
      const buildQuery = (withOpeningHours: boolean) => {
        const businessSelect = withOpeningHours
          ? 'business:businesses!offers_business_id_fkey(*, opening_hours)'
          : 'business:businesses!offers_business_id_fkey(*)';
        let query = supabase!
          .from('offers')
          .select(
            `
            *,
            ${businessSelect},
            governorate:governorates(*)
          `
          )
          .eq('status', 'approved')
          .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
          .order('is_featured', { ascending: false })
          .order('created_at', { ascending: false });

        if (filters?.category && filters.category !== 'all') {
          query = query.eq('category', filters.category);
        }
        if (filters?.governorateId && filters.governorateId !== 'all') {
          query = query.eq('governorate_id', filters.governorateId);
        }
        if (filters?.featuredOnly) {
          query = query.eq('is_featured', true).limit(6);
        }
        return query;
      };

      let { data, error } = await buildQuery(true);
      if (error && isMissingOpeningHoursColumnError(error)) {
        ({ data, error } = await buildQuery(false));
      }
      if (error) {
        console.error('[offers] query failed:', {
          code: error.code,
          message: error.message,
          hint: error.hint,
          details: error.details,
        });
        if (filters?.throwOnError) throw error;
        return cached?.data ?? [];
      }
      if (!data) {
        console.error('[offers] unexpected null response for cacheKey:', cacheKey);
        if (filters?.throwOnError) throw new Error('EMPTY_NULL_RESPONSE');
        return cached?.data ?? [];
      }

      const now = Date.now();
      const filtered = (data as Offer[]).filter(
        (o) => !o.ends_at || new Date(o.ends_at).getTime() >= now
      );
      if (
        filters?.preserveOnEmpty &&
        filtered.length === 0 &&
        cached &&
        cached.data.length > 0
      ) {
        console.warn('[offers] refresh returned empty while valid cached offers exist; preserving previous data', {
          cacheKey,
          previousCount: cached.data.length,
        });
        if (filters?.throwOnError) throw new Error('EMPTY_REFRESH_RESULT');
        return cached.data;
      }
      if (requestVersion === offersCacheVersion.get(cacheKey)) {
        offersCache.set(cacheKey, { data: filtered, expiresAt: now + OFFERS_CACHE_TTL_MS });
      }
      return filtered;
    } finally {
      if (shouldTrackInFlight && requestVersion === offersCacheVersion.get(cacheKey)) {
        offersInFlight.delete(cacheKey);
      }
    }
  })();

  if (shouldTrackInFlight) {
    offersInFlight.set(cacheKey, promise);
  }
  return promise;
}

export async function fetchFavoriteOfferIds(userId: string): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('favorite_offers')
    .select('offer_id')
    .eq('user_id', userId);
  if (error || !data) return [];
  return data.map((row: { offer_id: string }) => row.offer_id);
}

export async function fetchFavoriteOffers(
  userId: string,
  options?: { throwOnError?: boolean }
): Promise<Offer[]> {
  if (!supabase) {
    if (options?.throwOnError) throw new Error('BACKEND_UNAVAILABLE');
    return [];
  }
  const buildFavoritesQuery = (withOpeningHours: boolean) => {
    const businessSelect = withOpeningHours
      ? 'business:businesses!offers_business_id_fkey(*, opening_hours)'
      : 'business:businesses!offers_business_id_fkey(*)';
    return supabase!
      .from('favorite_offers')
      .select(
        `
        offer_id,
        offer:offers(
          *,
          ${businessSelect},
          governorate:governorates(*)
        )
      `
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
  };

  let { data, error } = await buildFavoritesQuery(true);
  if (error && isMissingOpeningHoursColumnError(error)) {
    ({ data, error } = await buildFavoritesQuery(false));
  }

  if (error) {
    console.error('[favorites] query failed:', {
      code: error.code,
      message: error.message,
      hint: error.hint,
      details: error.details,
    });
    if (options?.throwOnError) throw error;
    return [];
  }
  if (!data) {
    console.error('[favorites] unexpected null response');
    if (options?.throwOnError) throw new Error('EMPTY_NULL_RESPONSE');
    return [];
  }
  const now = Date.now();
  const offers: Offer[] = [];
  for (const row of data as unknown as Array<{ offer: Offer | null }>) {
    if (
      row.offer &&
      row.offer.status === 'approved' &&
      (!row.offer.ends_at || new Date(row.offer.ends_at).getTime() >= now)
    ) {
      offers.push(row.offer);
    }
  }
  return offers;
}

export async function toggleFavoriteOffer(
  userId: string,
  offerId: string,
  isCurrentlyFavorite: boolean
): Promise<boolean> {
  if (!supabase) throw new Error('Backend unavailable');
  if (isCurrentlyFavorite) {
    const { error } = await supabase
      .from('favorite_offers')
      .delete()
      .eq('user_id', userId)
      .eq('offer_id', offerId);
    if (error) throw error;
    return false;
  } else {
    const { error } = await supabase
      .from('favorite_offers')
      .insert({ user_id: userId, offer_id: offerId });
    if (error) throw error;
    return true;
  }
}

const NEWS_CACHE_TTL_MS = 30_000;
const newsCache = new Map<string, { data: NewsItem[]; expiresAt: number }>();
const newsInFlight = new Map<string, Promise<NewsItem[]>>();

export function clearNewsCache(): void {
  for (const [key, entry] of newsCache.entries()) {
    newsCache.set(key, { data: entry.data, expiresAt: 0 });
  }
}

export async function fetchPublishedNews(
  category?: NewsCategory | 'all',
  limit?: number,
  options?: { throwOnError?: boolean; forceRefresh?: boolean }
): Promise<NewsItem[]> {
  if (!supabase) {
    if (options?.throwOnError) throw new Error('BACKEND_UNAVAILABLE');
    return [];
  }

  const cacheKey = `${category || 'all'}|${limit || 'all'}`;
  const cached = newsCache.get(cacheKey);
  if (!options?.forceRefresh) {
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    const existing = newsInFlight.get(cacheKey);
    if (existing) return existing;
  }

  const promise = (async () => {
    let query = supabase
      .from('news')
      .select('*')
      .eq('is_published', true)
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (category && category !== 'all') {
      query = query.eq('category', category);
    }
    if (limit) {
      query = query.limit(limit);
    }

    const { data, error } = await query;
    if (error) {
      console.error('[news] query failed:', {
        code: error.code,
        message: error.message,
        hint: error.hint,
        details: error.details,
      });
      if (options?.throwOnError) throw error;
      return cached?.data ?? [];
    }
    if (!data) {
      console.error('[news] unexpected null response');
      if (options?.throwOnError) throw new Error('EMPTY_NULL_RESPONSE');
      return cached?.data ?? [];
    }
    const rows = data as NewsItem[];
    newsCache.set(cacheKey, { data: rows, expiresAt: Date.now() + NEWS_CACHE_TTL_MS });
    return rows;
  })().finally(() => {
    newsInFlight.delete(cacheKey);
  });

  if (!options?.forceRefresh) {
    newsInFlight.set(cacheKey, promise);
  }
  return promise;
}

export async function fetchNotifications(
  userId?: string,
  options?: { throwOnError?: boolean }
): Promise<NotificationRecord[]> {
  if (!supabase) {
    if (options?.throwOnError) throw new Error('BACKEND_UNAVAILABLE');
    return [];
  }
  const query = userId
    ? supabase
        .from('notifications')
        .select('*')
        .or(`user_id.eq.${userId},user_id.is.null`)
        .order('created_at', { ascending: false })
        .limit(50)
    : supabase
        .from('notifications')
        .select('*')
        .is('user_id', null)
        .order('created_at', { ascending: false })
        .limit(20);

  const { data, error } = await query;
  if (error) {
    console.error('[notifications] query failed:', {
      code: error.code,
      message: error.message,
      hint: error.hint,
      details: error.details,
    });
    if (options?.throwOnError) throw error;
    return [];
  }
  if (!data) {
    console.error('[notifications] unexpected null response');
    if (options?.throwOnError) throw new Error('EMPTY_NULL_RESPONSE');
    return [];
  }
  return data as NotificationRecord[];
}

export async function markNotificationAsRead(notificationId: string, userId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId)
    .eq('user_id', userId);
  if (error) throw error;
}

/**
 * Fetches the exact count of unread personal notifications belonging strictly
 * to the currently authenticated student.
 */
export async function fetchUnreadNotificationCount(userId: string): Promise<number> {
  if (!supabase || !userId) return 0;
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) {
    console.warn('[notifications] unread count failed:', error.message);
    return 0;
  }
  return typeof count === 'number' && Number.isFinite(count) && count > 0 ? count : 0;
}

/**
 * Persists first-time tutorial completion in Supabase when Migration 011's
 * `complete_student_tutorial()` RPC is deployed. Fails silently if not yet applied
 * because local per-user storage handles persistence in the meantime.
 */
export async function markTutorialCompleted(userId: string): Promise<boolean> {
  if (!supabase || !userId) return false;
  try {
    const { error } = await supabase.rpc('complete_student_tutorial');
    if (!error) return true;
    return false;
  } catch {
    return false;
  }
}

export async function updateUserProfile(
  userId: string,
  updates: {
    full_name: string;
    phone: string | null;
    governorate_id: string | null;
    university_id: string | null;
    custom_university: string | null;
    faculty_id?: string | null;
    major: string | null;
    avatar_url?: string | null;
    preferred_lang?: 'ar' | 'en';
  }
): Promise<Profile> {
  if (!supabase) throw new Error('Backend unavailable');
  // Never pass protected columns (role, points_balance, referral_code, referred_by, is_verified)
  const payload: Record<string, unknown> = {
    full_name: updates.full_name,
    phone: updates.phone,
    governorate_id: updates.governorate_id,
    university_id: updates.university_id,
    custom_university: updates.custom_university,
    major: updates.major,
  };
  if (updates.faculty_id !== undefined) {
    payload.faculty_id = updates.faculty_id;
  }
  if (updates.avatar_url !== undefined) {
    payload.avatar_url = updates.avatar_url;
  }
  if (updates.preferred_lang) {
    payload.preferred_lang = updates.preferred_lang;
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Profile;
}

export async function updateUserAvatarUrl(
  userId: string,
  avatarUrl: string | null
): Promise<Profile> {
  if (!supabase) throw new Error('Backend unavailable');
  const { data, error } = await supabase
    .from('profiles')
    .update({ avatar_url: avatarUrl })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) throw error;
  return data as Profile;
}

function extractAvatarStoragePath(avatarUrl: string | null | undefined, userId: string): string | null {
  if (!avatarUrl || !userId) return null;
  try {
    const parsed = new URL(avatarUrl);
    const marker = '/storage/v1/object/public/avatars/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    const decoded = decodeURIComponent(parsed.pathname.slice(idx + marker.length));
    if (!decoded.startsWith(`${userId}/`) || decoded.includes('..')) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export async function deleteAvatarFile(userId: string, avatarUrl: string | null | undefined): Promise<void> {
  if (!supabase) return;
  const path = extractAvatarStoragePath(avatarUrl, userId);
  if (!path) return;
  await supabase.storage.from('avatars').remove([path]);
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  if (!supabase) throw new Error('Backend unavailable');
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WEBP.');
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('حجم الصورة يجب ألا يتجاوز 4 ميغابايت.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
  const filePath = `${userId}/avatar-${Date.now()}.${safeExt}`;

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, file, { upsert: true, contentType: file.type });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function removeAvatar(userId: string, currentUrl?: string | null): Promise<Profile> {
  if (!supabase) throw new Error('Backend unavailable');
  const updated = await updateUserAvatarUrl(userId, null);
  try {
    await deleteAvatarFile(userId, currentUrl);
  } catch {
    // Non-fatal: profile avatar_url is already cleared
  }
  return updated;
}

export async function fetchPointsHistory(userId: string): Promise<PointsTransaction[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('points_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error || !data) return [];
  return data as PointsTransaction[];
}

export interface PointsLedgerTotals {
  purchasesTotal: number;
  referralsTotal: number;
}

export async function fetchPointsLedgerTotals(userId: string): Promise<PointsLedgerTotals> {
  if (!supabase) return { purchasesTotal: 0, referralsTotal: 0 };
  const { data, error } = await supabase
    .from('points_transactions')
    .select('tx_type, amount')
    .eq('user_id', userId);

  if (error || !data) {
    return { purchasesTotal: 0, referralsTotal: 0 };
  }

  let purchasesTotal = 0;
  let referralsTotal = 0;
  for (const row of data as Array<{ tx_type: string; amount: number }>) {
    const amt = Number(row.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    if (row.tx_type === 'purchase_reward') purchasesTotal += amt;
    if (row.tx_type === 'referral_bonus') referralsTotal += amt;
  }

  return { purchasesTotal, referralsTotal };
}

export async function fetchReferrals(userId: string): Promise<ReferralRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('referrals')
    .select('*')
    .eq('referrer_id', userId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data as ReferralRecord[];
}

export async function applyReferralCode(code: string): Promise<{ ok: boolean; reason?: string; reward_points?: number }> {
  if (!supabase) throw new Error('Backend unavailable');
  const { data, error } = await supabase.rpc('apply_referral_code', { p_code: code.trim() });
  if (error) throw error;
  return data as { ok: boolean; reason?: string; reward_points?: number };
}

export async function fetchMyComplaints(userId: string): Promise<ComplaintRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('complaints')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data as ComplaintRecord[];
}

export async function submitComplaint(params: {
  userId: string;
  fullName: string;
  governorateId: string | null;
  contactPhone: string;
  category: string;
  title: string;
  details: string;
  attachmentFile?: File | null;
}): Promise<ComplaintRecord> {
  if (!supabase) throw new Error('Backend unavailable');

  const attachmentUrls: string[] = [];
  if (params.attachmentFile) {
    const file = params.attachmentFile;
    if (file.size > 6 * 1024 * 1024) {
      throw new Error('حجم المرفق يجب ألا يتجاوز 6 ميغابايت.');
    }
    const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
    const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(ext) ? ext : 'bin';
    const path = `${params.userId}/${Date.now()}.${safeExt}`;
    const { error: uploadErr } = await supabase.storage
      .from('complaint-attachments')
      .upload(path, file, { contentType: file.type });
    if (uploadErr) throw uploadErr;
    attachmentUrls.push(path);
  }

  const { data, error } = await supabase
    .from('complaints')
    .insert({
      user_id: params.userId,
      full_name: params.fullName,
      governorate_id: params.governorateId,
      contact_phone: params.contactPhone,
      category: params.category,
      title: params.title,
      details: params.details,
      attachment_urls: attachmentUrls,
      reference_number: '',
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as ComplaintRecord;
}

const AI_CLIENT_TIMEOUT_MS = 140_000;

async function getFreshAccessToken(fallbackToken?: string): Promise<string> {
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const currentSession = data.session;
      if (currentSession) {
        const nowSec = Math.floor(Date.now() / 1000);
        const expiresSoon =
          typeof currentSession.expires_at === 'number' &&
          currentSession.expires_at - nowSec < 60;
        if (expiresSoon) {
          const { data: refreshed } = await supabase.auth.refreshSession();
          if (refreshed.session?.access_token) {
            return refreshed.session.access_token;
          }
        }
        if (currentSession.access_token) {
          return currentSession.access_token;
        }
      } else {
        // Attempt a single session restore/refresh if getSession returned null
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session?.access_token) {
          return refreshed.session.access_token;
        }
      }
    } catch {
      // fall through to fallback token
    }
  }
  return fallbackToken || '';
}

async function authorizedStudyFetch(
  url: string,
  body: Record<string, unknown>,
  accessToken: string,
  outputLanguage: 'ar' | 'en'
): Promise<Record<string, unknown>> {
  const send = async (token: string): Promise<Response> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), AI_CLIENT_TIMEOUT_MS);
    try {
      return await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  let token = await getFreshAccessToken(accessToken);
  if (!token) {
    throw new ApiError(
      outputLanguage === 'en'
        ? 'Please sign in again to use the AI Study Assistant.'
        : 'يرجى تسجيل الدخول مجدداً لاستخدام مساعد الدراسة الذكي.',
      401
    );
  }

  let response: Response;
  try {
    response = await send(token);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        outputLanguage === 'en'
          ? 'The request took too long to complete. Please try again or shorten the material.'
          : 'استغرق التحليل وقتاً أطول من المعتاد. يرجى المحاولة مجدداً أو تقليل حجم المحتوى.',
        504
      );
    }
    throw new ApiError(
      outputLanguage === 'en'
        ? 'Unable to connect to the server. Please check your internet connection and try again.'
        : 'تعذر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.'
    );
  }

  // If access token expired while tab was idle, refresh once and retry
  if (response.status === 401 && supabase) {
    try {
      const { data: refreshed } = await supabase.auth.refreshSession();
      const nextToken = refreshed.session?.access_token;
      if (nextToken && nextToken !== token) {
        token = nextToken;
        response = await send(token);
      }
    } catch {
      // Keep original 401 response
    }
  }

  const rawText = await response.text();
  let payload: Record<string, unknown> = {};
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      payload = {};
    }
  }

  if (!response.ok) {
    const serverError = typeof payload.error === 'string' && payload.error.trim()
      ? payload.error.trim()
      : '';
    if (serverError) {
      throw new ApiError(serverError, response.status);
    }
    if (response.status === 413) {
      throw new ApiError(
        outputLanguage === 'en'
          ? 'The uploaded file is too large. Maximum PDF size is 11 MB.'
          : 'حجم الملف المرفق كبير جداً. الحد الأقصى لملف PDF هو 11 ميغابايت.',
        413
      );
    }
    throw new ApiError(
      outputLanguage === 'en'
        ? 'Could not process the request right now. Please try again shortly.'
        : 'تعذر معالجة الطلب حالياً. يرجى المحاولة بعد قليل.',
      response.status
    );
  }

  return payload;
}

export interface SummarizeLectureResponse extends StudyAnalysisResult {
  _meta?: {
    wasChunked?: boolean;
    chunksProcessed?: number;
  };
}

export async function summarizeLectureWithAI(params: {
  accessToken: string;
  title: string;
  language: 'ar' | 'en' | 'fr' | 'mixed';
  rawText: string;
  instructions?: string;
  fileDataBase64?: string;
  fileMimeType?: string;
  universityName?: string;
  facultyName?: string;
  subjectName?: string;
  outputLanguage: 'ar' | 'en';
}): Promise<SummarizeLectureResponse> {
  const payload = await authorizedStudyFetch(
    '/api/study/summarize',
    {
      title: params.title,
      language: params.language,
      rawText: params.rawText,
      instructions: params.instructions?.trim() || undefined,
      fileDataBase64: params.fileDataBase64,
      fileMimeType: params.fileMimeType,
      universityName: params.universityName,
      facultyName: params.facultyName,
      subjectName: params.subjectName,
      outputLanguage: params.outputLanguage,
    },
    params.accessToken,
    params.outputLanguage
  );

  const result = payload.result as Partial<StudyAnalysisResult> | undefined;
  const hasContent = Boolean(
    result &&
      (result.executive_summary?.trim() ||
        (Array.isArray(result.key_ideas) && result.key_ideas.length > 0) ||
        (Array.isArray(result.sections) && result.sections.length > 0))
  );

  if (!result || !hasContent) {
    throw new ApiError(
      params.outputLanguage === 'en'
        ? 'The AI returned an empty summary. Please try again or provide clearer lecture content.'
        : 'لم يتمكن الذكاء الاصطناعي من استخراج ملخص واضح من هذا المحتوى. يرجى المحاولة مجدداً أو توفير نص/صورة أوضح.'
    );
  }

  const meta = payload.meta as { wasChunked?: boolean; chunksProcessed?: number } | undefined;
  return {
    ...(result as StudyAnalysisResult),
    quiz_questions: [],
    _meta: meta,
  };
}

export async function generateQuizWithAI(params: {
  accessToken: string;
  title: string;
  language: 'ar' | 'en' | 'fr' | 'mixed';
  rawText?: string;
  summaryText?: string;
  fileDataBase64?: string;
  fileMimeType?: string;
  difficulty: DifficultyLevel;
  quizQuestionCount: number;
  optionsCount: number;
  outputLanguage: 'ar' | 'en';
}): Promise<Array<{
  question_text: string;
  options: string[];
  correct_option_index: number;
  explanation: string;
}>> {
  const payload = await authorizedStudyFetch(
    '/api/study/quiz',
    {
      title: params.title,
      language: params.language,
      rawText: params.rawText || '',
      summaryText: params.summaryText || '',
      fileDataBase64: params.fileDataBase64,
      fileMimeType: params.fileMimeType,
      difficulty: params.difficulty,
      quizQuestionCount: params.quizQuestionCount,
      optionsCount: params.optionsCount,
      outputLanguage: params.outputLanguage,
    },
    params.accessToken,
    params.outputLanguage
  );

  if (!Array.isArray(payload.questions)) {
    throw new ApiError(
      params.outputLanguage === 'en'
        ? 'Could not generate the quiz right now. Please try again.'
        : 'تعذر إنشاء الاختبار حالياً. يرجى المحاولة لاحقاً.'
    );
  }
  return payload.questions as Array<{
    question_text: string;
    options: string[];
    correct_option_index: number;
    explanation: string;
  }>;
}

export async function analyzeLectureWithAI(params: {
  accessToken: string;
  title: string;
  language: 'ar' | 'en' | 'fr' | 'mixed';
  rawText: string;
  fileDataBase64?: string;
  fileMimeType?: string;
  universityName?: string;
  facultyName?: string;
  subjectName?: string;
  difficulty: DifficultyLevel;
  quizQuestionCount: number;
  optionsCount?: number;
  outputLanguage: 'ar' | 'en';
}): Promise<StudyAnalysisResult> {
  const payload = await authorizedStudyFetch(
    '/api/study/analyze',
    {
      title: params.title,
      language: params.language,
      rawText: params.rawText,
      fileDataBase64: params.fileDataBase64,
      fileMimeType: params.fileMimeType,
      universityName: params.universityName,
      facultyName: params.facultyName,
      subjectName: params.subjectName,
      difficulty: params.difficulty,
      quizQuestionCount: params.quizQuestionCount,
      optionsCount: params.optionsCount ?? 4,
      outputLanguage: params.outputLanguage,
    },
    params.accessToken,
    params.outputLanguage
  );

  if (!payload.result) {
    throw new ApiError(
      params.outputLanguage === 'en'
        ? 'Could not analyze the lecture right now. Please try again.'
        : 'تعذر تحليل المحاضرة حالياً. يرجى المحاولة لاحقاً.'
    );
  }
  return payload.result as StudyAnalysisResult;
}

export async function saveSummaryOnlyToDB(params: {
  userId: string;
  title: string;
  language: 'ar' | 'en' | 'fr' | 'mixed';
  sourceType: 'text' | 'pdf' | 'image' | 'camera';
  rawText: string;
  universityId: string | null;
  facultyId: string | null;
  customSubject: string | null;
  summary: Omit<StudyAnalysisResult, 'quiz_questions'>;
}): Promise<{ lectureId: string; summaryId: string }> {
  if (!supabase) throw new Error('Backend unavailable');

  const isUuid = (v: string | null) =>
    Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

  const { data: lecture, error: lecErr } = await supabase
    .from('lectures')
    .insert({
      user_id: params.userId,
      title: params.title,
      language: params.language,
      source_type: params.sourceType,
      raw_text: params.rawText.slice(0, 60000),
      university_id: isUuid(params.universityId) ? params.universityId : null,
      faculty_id: isUuid(params.facultyId) ? params.facultyId : null,
      custom_subject: params.customSubject,
    })
    .select('id')
    .single();

  if (lecErr || !lecture) throw lecErr || new Error('Failed to save lecture');

  const { data: summaryRow, error: sumErr } = await supabase
    .from('summaries')
    .insert({
      lecture_id: lecture.id,
      user_id: params.userId,
      executive_summary: params.summary.executive_summary,
      key_ideas: params.summary.key_ideas,
      sections: params.summary.sections,
      difficult_concepts: params.summary.difficult_concepts,
      glossary: params.summary.glossary,
      study_tips: params.summary.study_tips,
      practice_questions: params.summary.practice_questions,
    })
    .select('id')
    .single();

  if (sumErr || !summaryRow) throw sumErr || new Error('Failed to save summary');

  const { error: savedLecErr } = await supabase.from('saved_lectures').insert({
    user_id: params.userId,
    lecture_id: lecture.id,
  });
  if (savedLecErr) throw savedLecErr;

  return { lectureId: lecture.id as string, summaryId: summaryRow.id as string };
}

export async function saveQuizOnlyToDB(params: {
  userId: string;
  lectureId: string | null;
  title: string;
  difficulty: DifficultyLevel;
  questions: Array<{
    question_text: string;
    options: string[];
    correct_option_index: number;
    explanation: string;
  }>;
}): Promise<{ quizId: string }> {
  if (!supabase) throw new Error('Backend unavailable');

  const isUuid = (v: string | null) =>
    Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

  const { data: quiz, error: quizErr } = await supabase
    .from('quizzes')
    .insert({
      user_id: params.userId,
      lecture_id: isUuid(params.lectureId) ? params.lectureId : null,
      title: params.title,
      difficulty: params.difficulty,
      question_count: params.questions.length,
    })
    .select('id')
    .single();

  if (quizErr || !quiz) throw quizErr || new Error('Failed to save quiz');

  const questionRows = params.questions.map((q, idx) => ({
    quiz_id: quiz.id,
    question_text: q.question_text,
    options: q.options,
    correct_option_index: Math.max(0, Math.min(q.options.length - 1, q.correct_option_index)),
    explanation: q.explanation,
    difficulty: params.difficulty,
    sort_order: idx,
  }));

  const { error: qErr } = await supabase.from('quiz_questions').insert(questionRows);
  if (qErr) throw qErr;

  return { quizId: quiz.id as string };
}

export async function deleteLectureFromDB(userId: string, lectureId: string): Promise<void> {
  if (!supabase) throw new Error('Backend unavailable');
  const { error } = await supabase
    .from('lectures')
    .delete()
    .eq('id', lectureId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function saveStudyResultToDB(params: {
  userId: string;
  title: string;
  language: 'ar' | 'en' | 'fr' | 'mixed';
  sourceType: 'text' | 'pdf' | 'image' | 'camera';
  rawText: string;
  universityId: string | null;
  facultyId: string | null;
  customSubject: string | null;
  difficulty: DifficultyLevel;
  analysis: StudyAnalysisResult;
}): Promise<{ lectureId: string; quizId: string }> {
  if (!supabase) throw new Error('Backend unavailable');

  const isUuid = (v: string | null) =>
    Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

  const { data: lecture, error: lecErr } = await supabase
    .from('lectures')
    .insert({
      user_id: params.userId,
      title: params.title,
      language: params.language,
      source_type: params.sourceType,
      raw_text: params.rawText.slice(0, 60000),
      university_id: isUuid(params.universityId) ? params.universityId : null,
      faculty_id: isUuid(params.facultyId) ? params.facultyId : null,
      custom_subject: params.customSubject,
    })
    .select('id')
    .single();

  if (lecErr || !lecture) throw lecErr || new Error('Failed to save lecture');

  const { error: sumErr } = await supabase.from('summaries').insert({
    lecture_id: lecture.id,
    user_id: params.userId,
    executive_summary: params.analysis.executive_summary,
    key_ideas: params.analysis.key_ideas,
    sections: params.analysis.sections,
    difficult_concepts: params.analysis.difficult_concepts,
    glossary: params.analysis.glossary,
    study_tips: params.analysis.study_tips,
    practice_questions: params.analysis.practice_questions,
  });
  if (sumErr) throw sumErr;

  const { error: savedErr } = await supabase.from('saved_lectures').insert({
    user_id: params.userId,
    lecture_id: lecture.id,
  });
  if (savedErr) throw savedErr;

  const { data: quiz, error: quizErr } = await supabase
    .from('quizzes')
    .insert({
      user_id: params.userId,
      lecture_id: lecture.id,
      title: params.title,
      difficulty: params.difficulty,
      question_count: params.analysis.quiz_questions.length,
    })
    .select('id')
    .single();

  if (quizErr || !quiz) throw quizErr || new Error('Failed to save quiz');

  const questionRows = params.analysis.quiz_questions.map((q, idx) => ({
    quiz_id: quiz.id,
    question_text: q.question_text,
    options: q.options,
    correct_option_index: Math.max(0, Math.min(q.options.length - 1, q.correct_option_index)),
    explanation: q.explanation,
    difficulty: params.difficulty,
    sort_order: idx,
  }));

  const { error: qErr } = await supabase.from('quiz_questions').insert(questionRows);
  if (qErr) throw qErr;

  return { lectureId: lecture.id as string, quizId: quiz.id as string };
}

export async function fetchMyLectures(userId: string): Promise<LectureRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('lectures')
    .select('*, summaries(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error || !data) return [];
  return data as LectureRecord[];
}

export async function fetchMyQuizzes(userId: string): Promise<QuizRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('quizzes')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data as QuizRecord[];
}

export async function fetchQuizQuestions(quizId: string): Promise<QuizQuestionRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('quiz_questions')
    .select('*')
    .eq('quiz_id', quizId)
    .order('sort_order', { ascending: true });
  if (error || !data) return [];
  return data as QuizQuestionRecord[];
}

export async function submitQuizAttemptSecure(
  quizId: string,
  answers: Record<string, number>
): Promise<{
  attempt_id: string;
  score: number;
  total_questions: number;
  points_awarded: number;
  results: Array<{
    question_id: string;
    selected_index: number | null;
    correct_option_index: number;
    is_correct: boolean;
    explanation: string;
  }>;
}> {
  if (!supabase) throw new Error('Backend unavailable');
  const { data, error } = await supabase.rpc('submit_quiz_attempt', {
    p_quiz_id: quizId,
    p_answers: answers,
  });
  if (error) throw error;
  return data;
}

export async function fetchMyQuizAttempts(userId: string): Promise<QuizAttemptRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('quiz_attempts')
    .select('*, quiz:quizzes(title, difficulty)')
    .eq('user_id', userId)
    .order('completed_at', { ascending: false })
    .limit(30);
  if (error || !data) return [];
  return data as QuizAttemptRecord[];
}

// =============================================================================
// Unified Student Directory (reuses canonical `public.businesses` & `public.offers`)
// =============================================================================

export interface DirectoryListingPayload {
  name_ar: string;
  name_en: string | null;
  category: DirectoryBusinessCategory;
  governorate_id: string | null;
  address_ar: string | null;
  address_en: string | null;
  phone: string | null;
  logo_url: string | null;
  cover_image_url?: string | null;
  description_ar?: string | null;
  description_en?: string | null;
  maps_url?: string | null;
  whatsapp_url?: string | null;
  website_url?: string | null;
  social_links?: DirectorySocialLinks;
  display_order?: number;
  featured_offer_id?: string | null;
  is_active: boolean;
  is_verified: boolean;
}

function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeWhatsappUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const value = String(raw).trim();
  if (!value) return null;
  const asHttp = sanitizeHttpUrl(value);
  if (asHttp) return asHttp;
  const digits = value.replace(/[^\d]/g, '');
  if (digits.length >= 7 && digits.length <= 16) {
    return `https://wa.me/${digits}`;
  }
  return null;
}

function sanitizeSocialLinks(links?: DirectorySocialLinks | null): DirectorySocialLinks {
  if (!links || typeof links !== 'object' || Array.isArray(links)) return {};
  const result: DirectorySocialLinks = {};
  const ig = sanitizeHttpUrl(links.instagram);
  const fb = sanitizeHttpUrl(links.facebook);
  const tg = sanitizeHttpUrl(links.telegram);
  const tt = sanitizeHttpUrl(links.tiktok);
  if (ig) result.instagram = ig;
  if (fb) result.facebook = fb;
  if (tg) result.telegram = tg;
  if (tt) result.tiktok = tt;
  return result;
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    Boolean(error.message && /column .* does not exist|could not find the .* column/i.test(error.message))
  );
}

function isMissingOpeningHoursColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  return isMissingColumnError(error) && /opening_hours/i.test(error.message || '');
}

const BUSINESS_SELECT_WITH_HOURS = '*, opening_hours, governorate:governorates(*)';
const BUSINESS_SELECT_BASE = '*, governorate:governorates(*)';

function isInvalidEnumError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === '22P02' ||
    Boolean(error.message && /invalid input value for enum/i.test(error.message))
  );
}

const warnedMissingEnumCategories = new Set<string>();
const UNCONFIRMED_ENUM_CATEGORIES = new Set<DirectoryBusinessCategory>(['stores']);
const confirmedEnumCategories = new Set<DirectoryBusinessCategory>();

export function isDirectoryCategoryEnabledInDb(category: DirectoryBusinessCategory): boolean {
  return !UNCONFIRMED_ENUM_CATEGORIES.has(category) || confirmedEnumCategories.has(category);
}

const DIRECTORY_CACHE_TTL_MS = 30_000;
const directoryCache = new Map<
  string,
  { data: { listings: DirectoryListing[]; extendedSchemaReady: boolean }; expiresAt: number }
>();
const directoryInFlight = new Map<
  string,
  Promise<{ listings: DirectoryListing[]; extendedSchemaReady: boolean }>
>();
const directoryCacheVersion = new Map<string, number>();

export function clearDirectoryCache(): void {
  // Expire entries without deleting data so transient errors can fall back to last good snapshot.
  for (const [key, entry] of directoryCache.entries()) {
    directoryCache.set(key, { data: entry.data, expiresAt: 0 });
  }
}

export async function fetchDirectoryListings(options?: {
  category?: DirectoryBusinessCategory | 'all';
  governorateId?: string | 'all';
  includeInactive?: boolean;
  throwOnError?: boolean;
  forceRefresh?: boolean;
  preserveOnEmpty?: boolean;
}): Promise<{ listings: DirectoryListing[]; extendedSchemaReady: boolean }> {
  const client = supabase;
  if (!client) {
    if (options?.throwOnError) {
      throw new Error('BACKEND_UNAVAILABLE');
    }
    return { listings: [], extendedSchemaReady: true };
  }

  const reqCategory = options?.category || 'all';
  const reqGov = options?.governorateId || 'all';
  const useCache = !options?.includeInactive;
  const cacheKey = `${reqCategory}|${reqGov}`;
  const cached = useCache ? directoryCache.get(cacheKey) : undefined;
  const nowTs = Date.now();

  if (useCache && !options?.forceRefresh) {
    if (cached && cached.expiresAt > nowTs) {
      return cached.data;
    }

    // Reuse a fresh superset cache snapshot in-memory to eliminate duplicate Supabase queries
    if (reqCategory !== 'all') {
      const catAll = directoryCache.get(`${reqCategory}|all`);
      if (reqGov !== 'all' && catAll && catAll.expiresAt > nowTs) {
        const filtered = catAll.data.listings.filter((item) => item.governorate_id === reqGov);
        return { listings: filtered, extendedSchemaReady: catAll.data.extendedSchemaReady };
      }
      const allAll = directoryCache.get('all|all');
      if (allAll && allAll.expiresAt > nowTs) {
        const filtered = allAll.data.listings.filter((item) => {
          if (item.category !== reqCategory) return false;
          if (reqGov !== 'all' && item.governorate_id !== reqGov) return false;
          return true;
        });
        return { listings: filtered, extendedSchemaReady: allAll.data.extendedSchemaReady };
      }
    } else if (reqGov !== 'all') {
      const allAll = directoryCache.get('all|all');
      if (allAll && allAll.expiresAt > nowTs) {
        const filtered = allAll.data.listings.filter((item) => item.governorate_id === reqGov);
        return { listings: filtered, extendedSchemaReady: allAll.data.extendedSchemaReady };
      }
    }

    const existing = directoryInFlight.get(cacheKey);
    if (existing) return existing;
  }

  const shouldTrackInFlight = useCache && !options?.forceRefresh;
  const requestVersion = (directoryCacheVersion.get(cacheKey) ?? 0) + 1;
  directoryCacheVersion.set(cacheKey, requestVersion);
  const loader = async (): Promise<{ listings: DirectoryListing[]; extendedSchemaReady: boolean }> => {
    let extendedSchemaReady = true;

    const skipDbCategoryFilter =
      reqCategory !== 'all' && !isDirectoryCategoryEnabledInDb(reqCategory);

    const runQuery = async (withDisplayOrder: boolean, withOpeningHours: boolean) => {
      let q = client
        .from('businesses')
        .select(withOpeningHours ? BUSINESS_SELECT_WITH_HOURS : BUSINESS_SELECT_BASE);

      if (!options?.includeInactive) {
        q = q.eq('is_active', true);
      }
      if (reqCategory !== 'all' && !skipDbCategoryFilter) {
        q = q.eq('category', reqCategory);
      }
      if (reqGov !== 'all') {
        q = q.eq('governorate_id', reqGov);
      }
      if (withDisplayOrder) {
        q = q.order('display_order', { ascending: true });
      }
      return q.order('created_at', { ascending: false });
    };

    let includeOpeningHours = true;
    let { data, error } = await runQuery(true, includeOpeningHours);
    if (error && isMissingOpeningHoursColumnError(error)) {
      includeOpeningHours = false;
      ({ data, error } = await runQuery(true, false));
    }
    if (error && isMissingColumnError(error)) {
      extendedSchemaReady = false;
      ({ data, error } = await runQuery(false, includeOpeningHours));
      if (error && includeOpeningHours && isMissingOpeningHoursColumnError(error)) {
        ({ data, error } = await runQuery(false, false));
      }
    }

    if (error) {
      if (isInvalidEnumError(error) && reqCategory !== 'all') {
        if (!warnedMissingEnumCategories.has(reqCategory)) {
          warnedMissingEnumCategories.add(reqCategory);
          console.warn(
            `[directory] Category "${reqCategory}" is not yet in Postgres enum public.offer_category (code: ${error.code}). Showing empty state until enabled manually via SQL: alter type public.offer_category add value if not exists '${reqCategory}';`
          );
        }
        const emptyPayload = { listings: [], extendedSchemaReady };
        if (useCache && requestVersion === directoryCacheVersion.get(cacheKey)) {
          directoryCache.set(cacheKey, {
            data: emptyPayload,
            expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS,
          });
        }
        return emptyPayload;
      }

      console.error('[directory] query failed:', {
        category: reqCategory,
        governorateId: reqGov,
        code: error.code,
        message: error.message,
        hint: error.hint,
        details: error.details,
      });
      if (options?.throwOnError) throw error;
      return cached?.data ?? { listings: [], extendedSchemaReady };
    }
    if (!data) {
      console.error('[directory] unexpected null response for cacheKey:', cacheKey);
      if (options?.throwOnError) throw new Error('EMPTY_NULL_RESPONSE');
      return cached?.data ?? { listings: [], extendedSchemaReady };
    }

    const allRows = data as unknown as DirectoryListing[];
    for (const r of allRows) {
      if (r?.category) confirmedEnumCategories.add(r.category);
    }
    const rows = skipDbCategoryFilter
      ? allRows.filter((item) => item.category === reqCategory)
      : allRows;
    if (rows.length === 0) {
      if (
        options?.preserveOnEmpty &&
        cached &&
        cached.data.listings.length > 0
      ) {
        console.warn('[directory] refresh returned empty while valid cached listings exist; preserving previous data', {
          cacheKey,
          previousCount: cached.data.listings.length,
        });
        if (options?.throwOnError) throw new Error('EMPTY_REFRESH_RESULT');
        return cached.data;
      }
      const emptyPayload = { listings: [], extendedSchemaReady };
      if (useCache && requestVersion === directoryCacheVersion.get(cacheKey)) {
        directoryCache.set(cacheKey, {
          data: emptyPayload,
          expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS,
        });
      }
      return emptyPayload;
    }

    const sample = rows[0] as unknown as Record<string, unknown>;
    if (!('display_order' in sample) || !('description_ar' in sample)) {
      extendedSchemaReady = false;
    }

    // Reference existing approved offers (zero duplicated offer records)
    const businessIds = rows.map((r) => r.id);
    const featuredOfferIds = rows
      .map((r) => r.featured_offer_id)
      .filter((id): id is string => Boolean(id));

    const offersByBusiness = new Map<string, DirectoryOfferRef[]>();
    const offersById = new Map<string, DirectoryOfferRef>();
    const now = Date.now();

    try {
      const [byBizRes, byFeaturedRes] = await Promise.all([
        client
          .from('offers')
          .select('id, business_id, title_ar, title_en, discount_label, category, status, ends_at')
          .eq('status', 'approved')
          .in('business_id', businessIds),
        featuredOfferIds.length > 0
          ? client
              .from('offers')
              .select('id, business_id, title_ar, title_en, discount_label, category, status, ends_at')
              .eq('status', 'approved')
              .in('id', featuredOfferIds)
          : Promise.resolve({ data: [] as DirectoryOfferRef[], error: null }),
      ]);

      if (byBizRes.error) {
        console.warn('[directory] linked offers by business failed:', byBizRes.error.message);
      }
      if (byFeaturedRes.error) {
        console.warn('[directory] featured linked offers failed:', byFeaturedRes.error.message);
      }

      const addOffer = (offer: DirectoryOfferRef) => {
        if (offer.ends_at && new Date(offer.ends_at).getTime() < now) return;
        offersById.set(offer.id, offer);
        const list = offersByBusiness.get(offer.business_id) || [];
        if (!list.some((o) => o.id === offer.id)) {
          list.push(offer);
          offersByBusiness.set(offer.business_id, list);
        }
      };

      for (const o of (byBizRes.data || []) as DirectoryOfferRef[]) addOffer(o);
      for (const o of (byFeaturedRes.data || []) as DirectoryOfferRef[]) addOffer(o);
    } catch (err) {
      // Non-fatal: directory still renders cleanly even if offers query fails
      console.warn('[directory] linked offers enrichment failed:', err);
    }

    const enriched = rows.map((row) => {
      const combined: DirectoryOfferRef[] = [];
      if (row.featured_offer_id) {
        const feat = offersById.get(row.featured_offer_id);
        if (feat) combined.push(feat);
      }
      for (const o of offersByBusiness.get(row.id) || []) {
        if (!combined.some((c) => c.id === o.id)) {
          combined.push(o);
        }
      }
      return {
        ...row,
        linkedOffers: combined,
      };
    });

    const payload = { listings: enriched, extendedSchemaReady };
    if (useCache && requestVersion === directoryCacheVersion.get(cacheKey)) {
      directoryCache.set(cacheKey, {
        data: payload,
        expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS,
      });
    }
    return payload;
  };

  if (!shouldTrackInFlight) {
    return loader();
  }

  const promise = loader().finally(() => {
    if (requestVersion === directoryCacheVersion.get(cacheKey)) {
      directoryInFlight.delete(cacheKey);
    }
  });
  directoryInFlight.set(cacheKey, promise);
  return promise;
}

export async function fetchOffersForLinking(): Promise<DirectoryOfferRef[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('offers')
    .select('id, business_id, title_ar, title_en, discount_label, category, status, ends_at')
    .in('status', ['approved', 'pending_review'])
    .order('created_at', { ascending: false })
    .limit(100);
  if (error || !data) return [];
  return data as DirectoryOfferRef[];
}

function buildBusinessDbPayload(payload: DirectoryListingPayload, extended: boolean): Record<string, unknown> {
  const base: Record<string, unknown> = {
    name_ar: payload.name_ar.trim(),
    name_en: payload.name_en?.trim() || null,
    category: payload.category,
    governorate_id: payload.governorate_id || null,
    address_ar: payload.address_ar?.trim() || null,
    address_en: payload.address_en?.trim() || null,
    phone: payload.phone?.trim() || null,
    logo_url: sanitizeHttpUrl(payload.logo_url),
    is_active: payload.is_active,
    is_verified: payload.is_verified,
  };

  if (extended) {
    base.cover_image_url = sanitizeHttpUrl(payload.cover_image_url);
    base.description_ar = payload.description_ar?.trim() || null;
    base.description_en = payload.description_en?.trim() || null;
    base.maps_url = resolveBusinessMapsUrl({ maps_url: payload.maps_url });
    base.whatsapp_url = normalizeWhatsappUrl(payload.whatsapp_url);
    base.website_url = sanitizeHttpUrl(payload.website_url);
    base.social_links = sanitizeSocialLinks(payload.social_links);
    base.display_order = Number.isFinite(payload.display_order) ? Math.max(0, Math.round(payload.display_order!)) : 0;
    base.featured_offer_id = payload.featured_offer_id || null;
  }

  return base;
}

export async function createDirectoryListing(
  payload: DirectoryListingPayload,
  useExtendedColumns = true
): Promise<DirectoryListing> {
  if (!supabase) throw new Error('Backend unavailable');
  if (!isDirectoryCategoryEnabledInDb(payload.category)) {
    throw new ApiError(
      `Category "${payload.category}" is not yet enabled in the database enum public.offer_category.`
    );
  }
  let { data, error } = await supabase
    .from('businesses')
    .insert(buildBusinessDbPayload(payload, useExtendedColumns))
    .select(BUSINESS_SELECT_WITH_HOURS)
    .single();
  if (error && isMissingOpeningHoursColumnError(error)) {
    ({ data, error } = await supabase
      .from('businesses')
      .insert(buildBusinessDbPayload(payload, useExtendedColumns))
      .select(BUSINESS_SELECT_BASE)
      .single());
  }
  if (error) throw error;
  clearDirectoryCache();
  return data as unknown as DirectoryListing;
}

export async function updateDirectoryListing(
  id: string,
  payload: DirectoryListingPayload,
  useExtendedColumns = true
): Promise<DirectoryListing> {
  if (!supabase) throw new Error('Backend unavailable');
  if (!isDirectoryCategoryEnabledInDb(payload.category)) {
    throw new ApiError(
      `Category "${payload.category}" is not yet enabled in the database enum public.offer_category.`
    );
  }
  let { data, error } = await supabase
    .from('businesses')
    .update(buildBusinessDbPayload(payload, useExtendedColumns))
    .eq('id', id)
    .select(BUSINESS_SELECT_WITH_HOURS)
    .single();
  if (error && isMissingOpeningHoursColumnError(error)) {
    ({ data, error } = await supabase
      .from('businesses')
      .update(buildBusinessDbPayload(payload, useExtendedColumns))
      .eq('id', id)
      .select(BUSINESS_SELECT_BASE)
      .single());
  }
  if (error) throw error;
  clearDirectoryCache();
  return data as unknown as DirectoryListing;
}

export async function deleteDirectoryListing(id: string): Promise<void> {
  if (!supabase) throw new Error('Backend unavailable');
  const { error } = await supabase.from('businesses').delete().eq('id', id);
  if (error) throw error;
  clearDirectoryCache();
}

export async function uploadDirectoryMedia(file: File, kind: 'logo' | 'cover'): Promise<string> {
  if (!supabase) throw new Error('Backend unavailable');
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new ApiError('صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WEBP.');
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new ApiError('حجم الصورة يجب ألا يتجاوز 4 ميغابايت.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
  const rand = Math.random().toString(36).slice(2, 10);
  const filePath = `${kind}/${Date.now()}-${rand}.${safeExt}`;

  const { error } = await supabase.storage
    .from('directory-media')
    .upload(filePath, file, { upsert: true, contentType: file.type });

  if (error) throw error;
  const { data } = supabase.storage.from('directory-media').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function deleteDirectoryMedia(url: string | null | undefined): Promise<void> {
  if (!supabase || !url) return;
  try {
    const parsed = new URL(url);
    const marker = '/storage/v1/object/public/directory-media/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return;
    const decoded = decodeURIComponent(parsed.pathname.slice(idx + marker.length));
    if (!decoded || decoded.includes('..')) return;
    await supabase.storage.from('directory-media').remove([decoded]);
  } catch {
    // Non-fatal cleanup
  }
}

export async function fetchBusinessById(businessId: string): Promise<DirectoryListing | null> {
  if (!supabase || !businessId.trim()) return null;
  const cleanId = businessId.trim();

  let { data, error } = await supabase
    .from('businesses')
    .select(BUSINESS_SELECT_WITH_HOURS)
    .eq('id', cleanId)
    .eq('is_active', true)
    .maybeSingle();

  if (error && isMissingOpeningHoursColumnError(error)) {
    ({ data, error } = await supabase
      .from('businesses')
      .select(BUSINESS_SELECT_BASE)
      .eq('id', cleanId)
      .eq('is_active', true)
      .maybeSingle());
  }

  if (error || !data) return null;

  const listing = data as unknown as DirectoryListing;
  try {
    const { data: offersData } = await supabase
      .from('offers')
      .select('id, business_id, title_ar, title_en, discount_label, category, status, ends_at')
      .eq('status', 'approved')
      .eq('business_id', listing.id);
    const now = Date.now();
    listing.linkedOffers = ((offersData || []) as DirectoryOfferRef[]).filter(
      (o) => !o.ends_at || new Date(o.ends_at).getTime() >= now
    );
  } catch {
    // Non-fatal enrichment
  }
  return listing;
}

export async function fetchOfferById(offerId: string): Promise<Offer | null> {
  if (!supabase || !offerId.trim()) return null;
  const cleanId = offerId.trim();

  const buildQuery = (withOpeningHours: boolean) => {
    const businessSelect = withOpeningHours
      ? 'business:businesses!offers_business_id_fkey(*, opening_hours)'
      : 'business:businesses!offers_business_id_fkey(*)';
    return supabase!
      .from('offers')
      .select(`*, ${businessSelect}, governorate:governorates(*)`)
      .eq('id', cleanId)
      .eq('status', 'approved')
      .maybeSingle();
  };

  let { data, error } = await buildQuery(true);
  if (error && isMissingOpeningHoursColumnError(error)) {
    ({ data, error } = await buildQuery(false));
  }
  if (error || !data) return null;

  const offer = data as unknown as Offer;
  if (offer.ends_at && new Date(offer.ends_at).getTime() < Date.now()) {
    return null;
  }
  return offer;
}

