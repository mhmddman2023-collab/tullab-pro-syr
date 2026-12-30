import { isValidSafeUrl, stripInvisibleUrlChars } from './errors';
import type { DirectoryBusinessCategory, NotificationRecord, RouteId } from '../types';

export type NotificationDestination =
  | {
      kind: 'business';
      businessId: string;
      category?: DirectoryBusinessCategory;
      externalMapUrl?: string | null;
    }
  | {
      kind: 'offer';
      offerId: string;
      category?: DirectoryBusinessCategory;
      externalMapUrl?: string | null;
    }
  | {
      kind: 'university';
      universityId: string;
      externalMapUrl?: string | null;
    }
  | {
      kind: 'external_map';
      mapUrl: string;
    }
  | {
      kind: 'route';
      route: RouteId;
    };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_CATEGORIES = new Set<DirectoryBusinessCategory>([
  'stores',
  'restaurants',
  'cafes',
  'bookstores',
  'stationery',
  'institutes',
  'services',
  'hotels',
  'universities',
]);

const VALID_INTERNAL_ROUTES = new Set<RouteId>([
  'home',
  'offers',
  'directory',
  'category-stores',
  'category-restaurants',
  'category-cafes',
  'category-hotels',
  'category-stationery',
  'category-bookstores',
  'category-institutes',
  'category-services',
  'favorites',
  'news',
  'universities',
  'study',
  'quizzes',
  'rewards',
  'notifications',
  'complaints',
  'profile',
  'settings',
  'about',
  'guide',
  'privacy',
  'terms',
]);

const CATEGORY_ALIASES: Record<string, DirectoryBusinessCategory> = {
  store: 'stores',
  stores: 'stores',
  shop: 'stores',
  shops: 'stores',
  restaurant: 'restaurants',
  restaurants: 'restaurants',
  cafe: 'cafes',
  cafes: 'cafes',
  coffee: 'cafes',
  bookstore: 'bookstores',
  bookstores: 'bookstores',
  library: 'bookstores',
  stationery: 'stationery',
  institute: 'institutes',
  institutes: 'institutes',
  service: 'services',
  services: 'services',
  hotel: 'hotels',
  hotels: 'hotels',
  university: 'universities',
  universities: 'universities',
};

function asUuid(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = stripInvisibleUrlChars(value);
  return UUID_RE.test(trimmed) ? trimmed : null;
}

function asNonEmptyId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = stripInvisibleUrlChars(value);
  if (!trimmed || /\s/.test(trimmed)) return null;
  return UUID_RE.test(trimmed) ? trimmed : null;
}

function asCategory(value: unknown): DirectoryBusinessCategory | undefined {
  if (typeof value !== 'string') return undefined;
  const key = value.trim().toLowerCase();
  if (VALID_CATEGORIES.has(key as DirectoryBusinessCategory)) {
    return key as DirectoryBusinessCategory;
  }
  return CATEGORY_ALIASES[key];
}

function asSafeMapUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = stripInvisibleUrlChars(value);
  if (!trimmed) return null;
  if (/^geo:/i.test(trimmed)) return trimmed;
  if (isValidSafeUrl(trimmed) && /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function isMapHostname(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'maps.app.goo.gl' ||
      host === 'maps.apple.com' ||
      host === 'share.google' ||
      host.startsWith('maps.google.') ||
      (host === 'goo.gl' && parsed.pathname.startsWith('/maps')) ||
      (host.includes('google.') && parsed.pathname.startsWith('/maps'))
    );
  } catch {
    return false;
  }
}

function parseJsonObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function resolveFromStructuredObject(
  obj: Record<string, unknown>,
  fallbackMapUrl: string | null
): NotificationDestination | null {
  const mapUrl =
    asSafeMapUrl(obj.maps_url) ||
    asSafeMapUrl(obj.google_maps_url) ||
    asSafeMapUrl(obj.location_url) ||
    asSafeMapUrl(obj.map_url) ||
    fallbackMapUrl;

  const category = asCategory(obj.category ?? obj.business_category);

  // Explicit business ID fields
  const directBusinessId =
    asNonEmptyId(obj.business_id) ||
    asNonEmptyId(obj.businessId) ||
    asNonEmptyId(obj.place_id) ||
    asNonEmptyId(obj.establishment_id) ||
    asNonEmptyId(obj.store_id) ||
    asNonEmptyId(obj.restaurant_id);
  if (directBusinessId) {
    return {
      kind: 'business',
      businessId: directBusinessId,
      category,
      externalMapUrl: mapUrl,
    };
  }

  // Explicit offer ID fields
  const directOfferId = asNonEmptyId(obj.offer_id) || asNonEmptyId(obj.offerId);
  if (directOfferId) {
    return {
      kind: 'offer',
      offerId: directOfferId,
      category,
      externalMapUrl: mapUrl,
    };
  }

  // Explicit university ID fields
  const directUniversityId =
    asNonEmptyId(obj.university_id) || asNonEmptyId(obj.universityId);
  if (directUniversityId) {
    return {
      kind: 'university',
      universityId: directUniversityId,
      externalMapUrl: mapUrl,
    };
  }

  // Generic destination/target/entity pair
  const rawType = String(
    obj.destination_type ?? obj.target_type ?? obj.entity_type ?? obj.type ?? ''
  )
    .trim()
    .toLowerCase();
  const rawId = asNonEmptyId(
    obj.destination_id ?? obj.target_id ?? obj.entity_id ?? obj.id
  );

  if (rawId) {
    if (
      rawType === 'business' ||
      rawType === 'place' ||
      rawType === 'establishment' ||
      rawType === 'store' ||
      rawType === 'restaurant' ||
      rawType === 'cafe' ||
      rawType === 'directory' ||
      rawType === 'listing'
    ) {
      return { kind: 'business', businessId: rawId, category, externalMapUrl: mapUrl };
    }
    if (rawType === 'offer' || rawType === 'discount' || rawType === 'deal') {
      return { kind: 'offer', offerId: rawId, category, externalMapUrl: mapUrl };
    }
    if (rawType === 'university' || rawType === 'institute') {
      return { kind: 'university', universityId: rawId, externalMapUrl: mapUrl };
    }
  }

  if (mapUrl) {
    return { kind: 'external_map', mapUrl };
  }

  return null;
}

/**
 * Resolves a notification's destination strictly from structured database fields
 * (`business_id`, `offer_id`, `university_id`, `destination_id`, `action_route`,
 * `maps_url`, `location_url`, `metadata`, `data`).
 *
 * NEVER infers destinations from notification titles or body text.
 */
export function resolveNotificationDestination(
  notification: NotificationRecord | null | undefined
): NotificationDestination | null {
  if (!notification || typeof notification !== 'object') return null;

  const row = notification as unknown as Record<string, unknown>;
  const directMapUrl =
    asSafeMapUrl(row.maps_url) ||
    asSafeMapUrl(row.google_maps_url) ||
    asSafeMapUrl(row.location_url) ||
    asSafeMapUrl(row.map_url);

  // 1. Direct structured columns on notifications row
  const fromRow = resolveFromStructuredObject(
    {
      business_id: row.business_id,
      businessId: row.businessId,
      place_id: row.place_id,
      establishment_id: row.establishment_id,
      store_id: row.store_id,
      restaurant_id: row.restaurant_id,
      offer_id: row.offer_id,
      offerId: row.offerId,
      university_id: row.university_id,
      universityId: row.universityId,
      destination_type: row.destination_type,
      destination_id: row.destination_id,
      target_type: row.target_type,
      target_id: row.target_id,
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      category: row.category ?? row.business_category,
      maps_url: row.maps_url,
      google_maps_url: row.google_maps_url,
      location_url: row.location_url,
      map_url: row.map_url,
    },
    directMapUrl
  );
  if (fromRow) return fromRow;

  // 2. Structured JSON metadata / data / payload columns
  for (const key of ['metadata', 'data', 'payload', 'destination']) {
    const obj = parseJsonObject(row[key]);
    if (obj) {
      const resolved = resolveFromStructuredObject(obj, directMapUrl);
      if (resolved) return resolved;
    }
  }

  // 3. Existing `action_route` column (string JSON, prefixed URI, path, query, map URL, or internal route)
  const rawAction =
    typeof notification.action_route === 'string'
      ? stripInvisibleUrlChars(notification.action_route)
      : '';

  if (rawAction) {
    // 3a. JSON payload inside action_route
    const actionJson = parseJsonObject(rawAction);
    if (actionJson) {
      const resolved = resolveFromStructuredObject(actionJson, directMapUrl);
      if (resolved) return resolved;
    }

    // 3b. Prefixed identifier schemes: business:<uuid>, offer:<uuid>, university:<uuid>, maps:<url>
    const prefixed = rawAction.match(/^(business|place|establishment|listing|offer|university|maps|location):(.+)$/i);
    if (prefixed) {
      const scheme = prefixed[1].toLowerCase();
      const rest = stripInvisibleUrlChars(prefixed[2]);
      if (scheme === 'maps' || scheme === 'location') {
        const mapUrl = asSafeMapUrl(rest);
        if (mapUrl) return { kind: 'external_map', mapUrl };
      } else {
        const uuid = asUuid(rest);
        if (uuid) {
          if (scheme === 'offer') return { kind: 'offer', offerId: uuid, externalMapUrl: directMapUrl };
          if (scheme === 'university') return { kind: 'university', universityId: uuid, externalMapUrl: directMapUrl };
          return { kind: 'business', businessId: uuid, externalMapUrl: directMapUrl };
        }
      }
    }

    // 3c. External map URL or geo: URI
    const actionMapUrl = asSafeMapUrl(rawAction);
    if (actionMapUrl && (/^geo:/i.test(actionMapUrl) || isMapHostname(actionMapUrl))) {
      return { kind: 'external_map', mapUrl: actionMapUrl };
    }

    // 3d. Path or query string patterns (e.g. /businesses/<uuid>, /directory/restaurants/<uuid>, /offers/<uuid>?...)
    const [rawPath, rawQuery = ''] = rawAction.split('?');
    const cleanPath = rawPath.replace(/^\/+/, '').replace(/\/+$/, '');
    const params = new URLSearchParams(rawQuery);

    const queryResolved = resolveFromStructuredObject(
      {
        business_id: params.get('business_id') ?? params.get('businessId') ?? params.get('listing_id'),
        offer_id: params.get('offer_id') ?? params.get('offerId'),
        university_id: params.get('university_id') ?? params.get('universityId'),
        category: params.get('category'),
        maps_url: params.get('maps_url') ?? params.get('location_url'),
      },
      directMapUrl
    );
    if (queryResolved) return queryResolved;

    const segments = cleanPath.split('/').filter(Boolean);
    if (segments.length >= 2) {
      const head = segments[0].toLowerCase();
      const last = segments[segments.length - 1];
      const maybeUuid = asUuid(last);

      if (maybeUuid) {
        if (head === 'offer' || head === 'offers') {
          return { kind: 'offer', offerId: maybeUuid, externalMapUrl: directMapUrl };
        }
        if (head === 'university' || head === 'universities') {
          return { kind: 'university', universityId: maybeUuid, externalMapUrl: directMapUrl };
        }
        if (
          head === 'business' ||
          head === 'businesses' ||
          head === 'directory' ||
          head === 'listing' ||
          head === 'listings' ||
          head === 'place' ||
          head === 'places' ||
          head === 'store' ||
          head === 'stores' ||
          head === 'restaurant' ||
          head === 'restaurants'
        ) {
          const maybeCat =
            segments.length >= 3 ? asCategory(segments[1]) : asCategory(head);
          return {
            kind: 'business',
            businessId: maybeUuid,
            category: maybeCat,
            externalMapUrl: directMapUrl,
          };
        }
        if (head.startsWith('category-')) {
          const cat = asCategory(head.slice('category-'.length));
          return {
            kind: 'business',
            businessId: maybeUuid,
            category: cat,
            externalMapUrl: directMapUrl,
          };
        }
      }
    }

    // 3e. Plain valid internal route name (e.g. "offers", "category-restaurants", "universities")
    const normalizedRoute = cleanPath.toLowerCase() as RouteId;
    if (VALID_INTERNAL_ROUTES.has(normalizedRoute)) {
      return { kind: 'route', route: normalizedRoute };
    }
  }

  return directMapUrl ? { kind: 'external_map', mapUrl: directMapUrl } : null;
}

/**
 * Extracts a standalone external map URL from a notification when present,
 * separate from any internal business details page destination.
 */
export function extractNotificationExternalMapUrl(
  notification: NotificationRecord | null | undefined
): string | null {
  const dest = resolveNotificationDestination(notification);
  if (!dest) return null;
  if (dest.kind === 'external_map') return dest.mapUrl;
  if ('externalMapUrl' in dest && dest.externalMapUrl) return dest.externalMapUrl;
  return null;
}

/**
 * Formats an external map link appropriately for the current device:
 * - On iOS, converts `geo:` / Google Maps coordinate links to Apple Maps (`https://maps.apple.com/?...`).
 * - On Android & Desktop, preserves the exact Google Maps / saved HTTP(S) link.
 */
export function formatExternalMapUrlForDevice(rawUrl: string): string {
  const cleaned = stripInvisibleUrlChars(rawUrl);
  if (!cleaned) return '';

  const isIOS =
    typeof navigator !== 'undefined' &&
    (/iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1));

  // Convert geo:lat,lng into HTTPS maps URL for cross-platform safety
  const geoMatch = cleaned.match(/^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i);
  if (geoMatch) {
    const lat = geoMatch[1];
    const lng = geoMatch[2];
    return isIOS
      ? `https://maps.apple.com/?ll=${encodeURIComponent(`${lat},${lng}`)}&q=${encodeURIComponent(`${lat},${lng}`)}`
      : `https://www.google.com/maps?q=${encodeURIComponent(`${lat},${lng}`)}`;
  }

  if (isIOS) {
    try {
      const parsed = new URL(cleaned);
      const q = parsed.searchParams.get('q') || parsed.searchParams.get('query');
      if (q && /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(q.trim()) && parsed.hostname.includes('google.')) {
        return `https://maps.apple.com/?ll=${encodeURIComponent(q.trim())}&q=${encodeURIComponent(q.trim())}`;
      }
    } catch {
      // Preserve original URL if parsing fails
    }
  }

  return cleaned;
}

export function isAdvertisementNotification(notification: NotificationRecord): boolean {
  const type = String(notification.notification_type || '').toLowerCase();
  if (type === 'ad' || type === 'advertisement' || type === 'promotion' || type === 'promo') {
    return true;
  }
  const dest = resolveNotificationDestination(notification);
  return Boolean(dest && (dest.kind === 'business' || dest.kind === 'offer' || dest.kind === 'external_map'));
}
