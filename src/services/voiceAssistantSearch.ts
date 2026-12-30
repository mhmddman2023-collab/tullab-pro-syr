import { isBackendConfigured } from '../lib/supabase';
import { isValidSafeUrl } from '../lib/errors';
import {
  fetchApprovedOffers,
  fetchDirectoryListings,
  fetchPublishedNews,
} from './dataService';
import type {
  DirectoryBusinessCategory,
  Faculty,
  Governorate,
  Language,
  OfferCategory,
  RouteId,
  University,
} from '../types';

export interface AssistantSearchCard {
  id: string;
  kind: 'university' | 'offer' | 'business' | 'news';
  title: string;
  categoryLabel: string;
  description?: string;
  location?: string;
  imageUrl?: string;
  badge?: string;
  route: RouteId;
  routeLabel: string;
  offerCategory?: OfferCategory;
  directoryCategory?: DirectoryBusinessCategory;
  governorateId?: string;
}

export interface AssistantSearchRequest {
  domain: 'universities' | 'offers' | 'directory' | 'news';
  categories: DirectoryBusinessCategory[];
  governorateId?: string;
  governorateName?: string;
  searchTerm?: string;
}

export interface AssistantSearchOutcome {
  status: 'ok' | 'empty' | 'error' | 'unavailable';
  domain: AssistantSearchRequest['domain'];
  reply: string;
  spokenSummary: string;
  cards: AssistantSearchCard[];
  totalCount: number;
  route: RouteId;
  routeLabel: string;
  durationMs: number;
}

const MAX_CARDS = 6;

const CATEGORY_LABELS_AR: Record<DirectoryBusinessCategory, string> = {
  stores: 'متاجر',
  restaurants: 'مطاعم',
  cafes: 'مقاهي',
  bookstores: 'مكتبات',
  stationery: 'قرطاسية',
  institutes: 'معاهد تعليمية',
  services: 'خدمات طلابية',
  hotels: 'فنادق',
  universities: 'جامعات',
};

const CATEGORY_LABELS_EN: Record<DirectoryBusinessCategory, string> = {
  stores: 'Stores',
  restaurants: 'Restaurants',
  cafes: 'Cafes',
  bookstores: 'Bookstores',
  stationery: 'Stationery',
  institutes: 'Educational Institutes',
  services: 'Student Services',
  hotels: 'Hotels',
  universities: 'Universities',
};

const UNIVERSITY_TYPE_AR: Record<University['institution_type'], string> = {
  public_university: 'جامعة حكومية',
  virtual_university: 'جامعة افتراضية',
  higher_institute: 'معهد عالي',
  private_university: 'جامعة خاصة',
  other: 'مؤسسة تعليمية',
};

const UNIVERSITY_TYPE_EN: Record<University['institution_type'], string> = {
  public_university: 'Public University',
  virtual_university: 'Virtual University',
  higher_institute: 'Higher Institute',
  private_university: 'Private University',
  other: 'Institution',
};

function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CATEGORY_KEYWORDS: Array<{
  cat: DirectoryBusinessCategory;
  ar: string[];
  en: string[];
}> = [
  {
    cat: 'restaurants',
    ar: ['مطعم', 'مطاعم', 'اكل', 'طعام', 'وجبات'],
    en: ['restaurant', 'restaurants', 'food', 'dining'],
  },
  {
    cat: 'cafes',
    ar: ['مقهي', 'مقاهي', 'كافيه', 'كافيهات', 'قهوه'],
    en: ['cafe', 'cafes', 'coffee'],
  },
  {
    cat: 'bookstores',
    ar: ['مكتبه', 'مكتبات', 'كتب', 'كتاب'],
    en: ['bookstore', 'bookstores', 'library', 'libraries', 'books'],
  },
  {
    cat: 'stationery',
    ar: ['قرطاسيه', 'قرطاسية', 'ادوات مكتبيه', 'دفاتر'],
    en: ['stationery', 'notebooks', 'supplies'],
  },
  {
    cat: 'institutes',
    ar: ['معهد تعليمي', 'معاهد تعليميه', 'معاهد', 'معهد', 'كورسات', 'دورات'],
    en: ['educational institute', 'educational institutes', 'institute', 'institutes', 'courses'],
  },
  {
    cat: 'services',
    ar: ['خدمات طلابيه', 'خدمه طلابيه', 'خدمات'],
    en: ['student services', 'student service', 'services'],
  },
  {
    cat: 'hotels',
    ar: ['فندق', 'فنادق', 'اقامه'],
    en: ['hotel', 'hotels', 'stay'],
  },
  {
    cat: 'stores',
    ar: ['متجر', 'متاجر', 'محل', 'محلات'],
    en: ['store', 'stores', 'shop', 'shops'],
  },
];

const SEARCH_VERBS_AR = [
  'ابحث',
  'بحث',
  'اظهر',
  'اعرض',
  'فرجيني',
  'وريني',
  'هات',
  'قائمه',
  'الجميع',
  'جميع',
  'كل ال',
  'المسجله',
  'المسجلين',
  'المتاحه',
  'الموجوده',
  'موجود',
  'بدي',
  'اريد',
  'عطيني',
  'اعطني',
  'شو في',
  'وين في',
  'جد لي',
  'اوجد',
];

const SEARCH_VERBS_EN = [
  'search',
  'find',
  'show me',
  'show all',
  'list',
  'display',
  'available',
  'registered',
  'all registered',
  'give me',
  'browse',
  'look up',
  'lookup',
  'get ',
];

const PURE_EXPLAIN_AR = ['كيف اغير', 'كيف استخدم', 'اشرح لي', 'ما هو', 'فكره التطبيق'];
const PURE_EXPLAIN_EN = ['how do i', 'explain the', 'what is ', 'tell me about'];

const STOP_WORDS = new Set([
  'ابحث', 'عن', 'في', 'لي', 'ال', 'من', 'علي', 'على', 'كل', 'جميع', 'اظهر', 'اعرض', 'قائمه',
  'المسجله', 'المسجلين', 'المتاحه', 'الموجوده', 'داخل', 'التطبيق', 'تطبيق', 'طلاب', 'برو',
  'دليل', 'الطالب', 'قسم', 'عروض', 'العروض', 'جامعات', 'الجامعات', 'خصومات', 'الخصومات',
  'search', 'for', 'the', 'in', 'all', 'find', 'show', 'me', 'registered', 'available',
  'app', 'application', 'tullab', 'pro', 'list', 'display', 'offers', 'deals', 'universities',
  'university', 'student', 'directory', 'section', 'and', 'with', 'or', 'please',
]);

function stripArabicPrefixes(token: string): string {
  if (token.startsWith('وال') && token.length > 5) return token.slice(3);
  if (token.startsWith('ال') && token.length > 4) return token.slice(2);
  if (token.startsWith('و') && token.length > 4) return token.slice(1);
  return token;
}

function matchesKeywordPhrase(normalized: string, tokens: string[], rawKw: string): boolean {
  const kw = normalizeSearchText(rawKw);
  if (!kw) return false;
  if (kw.includes(' ')) {
    return normalized.includes(kw);
  }
  return tokens.some((tok) => {
    if (tok === kw) return true;
    const stripped = stripArabicPrefixes(tok);
    return stripped === kw;
  });
}

function detectCategories(normalized: string): DirectoryBusinessCategory[] {
  const tokens = normalized.split(' ').filter(Boolean);
  const hits: DirectoryBusinessCategory[] = [];
  for (const entry of CATEGORY_KEYWORDS) {
    const arHit = entry.ar.some((kw) => matchesKeywordPhrase(normalized, tokens, kw));
    const enHit = entry.en.some((kw) => matchesKeywordPhrase(normalized, tokens, kw));
    if (arHit || enHit) {
      hits.push(entry.cat);
    }
  }
  return hits;
}

function detectGovernorate(
  normalized: string,
  governorates: Governorate[],
  lang: Language
): { id: string; name: string } | undefined {
  for (const g of governorates) {
    const arNorm = normalizeSearchText(g.name_ar);
    const enNorm = normalizeSearchText(g.name_en);
    if ((arNorm && normalized.includes(arNorm)) || (enNorm && normalized.includes(enNorm))) {
      return { id: g.id, name: lang === 'ar' ? g.name_ar : g.name_en };
    }
  }
  return undefined;
}

function extractResidualSearchTerm(
  normalized: string,
  governorates: Governorate[]
): string | undefined {
  const skip = new Set<string>(STOP_WORDS);
  for (const entry of CATEGORY_KEYWORDS) {
    for (const kw of [...entry.ar, ...entry.en]) {
      for (const part of normalizeSearchText(kw).split(' ')) {
        if (part) skip.add(part);
      }
    }
  }
  for (const g of governorates) {
    for (const part of normalizeSearchText(g.name_ar).split(' ')) {
      if (part) skip.add(part);
    }
    for (const part of normalizeSearchText(g.name_en).split(' ')) {
      if (part) skip.add(part);
    }
  }
  const kept = normalized
    .split(' ')
    .filter((w) => {
      if (w.length < 2 || /^\d+$/.test(w)) return false;
      const stripped = stripArabicPrefixes(w);
      return !skip.has(w) && !skip.has(stripped);
    });
  const joined = kept.join(' ').trim();
  return joined.length >= 2 ? joined : undefined;
}

// Explicit mapping for quick menu items that should return real DB records immediately
export function getQuickActionSearchRequest(
  quickId: string
): AssistantSearchRequest | null {
  if (quickId === 'universities') {
    return { domain: 'universities', categories: [] };
  }
  if (quickId === 'offers') {
    return { domain: 'offers', categories: [] };
  }
  if (quickId === 'directory') {
    return { domain: 'directory', categories: [] };
  }
  return null;
}

// Decide whether free-form user input is requesting live records from Supabase
export function detectAssistantSearchIntent(
  input: string,
  governorates: Governorate[],
  lang: Language
): AssistantSearchRequest | null {
  const normalized = normalizeSearchText(input);
  if (!normalized) return null;

  const isPureExplain =
    PURE_EXPLAIN_AR.some((p) => normalized.startsWith(normalizeSearchText(p))) ||
    PURE_EXPLAIN_EN.some((p) => normalized.startsWith(normalizeSearchText(p)));

  const hasSearchVerb =
    SEARCH_VERBS_AR.some((v) => normalized.includes(normalizeSearchText(v))) ||
    SEARCH_VERBS_EN.some((v) => normalized.includes(normalizeSearchText(v)));

  const mentionsUniversities =
    normalized.includes('جامع') ||
    normalized.includes('university') ||
    normalized.includes('universities') ||
    normalized.includes('معهد عالي');

  const mentionsOffers =
    normalized.includes('عرض') ||
    normalized.includes('عروض') ||
    normalized.includes('خصم') ||
    normalized.includes('offer') ||
    normalized.includes('discount') ||
    normalized.includes('deal');

  const mentionsDirectory =
    normalized.includes('دليل الطالب') ||
    normalized.includes('دليل') ||
    normalized.includes('directory');

  const mentionsNews =
    normalized.includes('اخبار') ||
    normalized.includes('خبر') ||
    normalized.includes('منح') ||
    normalized.includes('news') ||
    normalized.includes('scholarship');

  const categories = detectCategories(normalized);
  const gov = detectGovernorate(normalized, governorates, lang);

  // If user clearly asks a "how do I / explain" question without a search verb, keep the explanation flow
  if (isPureExplain && !hasSearchVerb) {
    return null;
  }

  // Trigger DB search for explicit search verbs OR specific category/university/offer/directory browse requests
  const shouldSearch =
    hasSearchVerb ||
    categories.length > 0 ||
    (Boolean(gov) && (mentionsUniversities || mentionsOffers || mentionsDirectory));

  if (!shouldSearch) return null;

  const residual = extractResidualSearchTerm(normalized, governorates);

  if (mentionsUniversities && !mentionsOffers && categories.length === 0 && !mentionsDirectory) {
    return {
      domain: 'universities',
      categories: [],
      governorateId: gov?.id,
      governorateName: gov?.name,
      searchTerm: residual,
    };
  }

  if (mentionsNews && !mentionsOffers && !mentionsDirectory && categories.length === 0) {
    return {
      domain: 'news',
      categories: [],
      governorateId: gov?.id,
      governorateName: gov?.name,
      searchTerm: residual,
    };
  }

  if (mentionsOffers && !mentionsDirectory) {
    return {
      domain: 'offers',
      categories,
      governorateId: gov?.id,
      governorateName: gov?.name,
      searchTerm: residual,
    };
  }

  if (mentionsDirectory || categories.length > 0) {
    return {
      domain: 'directory',
      categories,
      governorateId: gov?.id,
      governorateName: gov?.name,
      searchTerm: residual,
    };
  }

  return null;
}

function safeImage(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  return isValidSafeUrl(url) ? url : undefined;
}

function matchesSearchTerm(term: string | undefined, fields: Array<string | null | undefined>): boolean {
  if (!term) return true;
  const normTerm = normalizeSearchText(term);
  if (!normTerm) return true;
  const tokens = normTerm.split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0) return true;
  const haystack = fields
    .filter((f): f is string => Boolean(f))
    .map((f) => normalizeSearchText(f))
    .join(' ');
  return tokens.every((tok) => haystack.includes(tok));
}

function formatCategorySummary(cats: DirectoryBusinessCategory[], lang: Language): string {
  const labels = lang === 'ar' ? CATEGORY_LABELS_AR : CATEGORY_LABELS_EN;
  return cats.map((c) => labels[c]).join(lang === 'ar' ? '، ' : ', ');
}

export async function executeAssistantSearch(
  req: AssistantSearchRequest,
  context: {
    lang: Language;
    universities: University[];
    governorates: Governorate[];
    faculties: Faculty[];
  }
): Promise<AssistantSearchOutcome> {
  const t0 = performance.now();
  const { lang, universities, governorates, faculties } = context;
  const govMap = new Map<string, Governorate>();
  for (const g of governorates) govMap.set(g.id, g);

  const catLabels = lang === 'ar' ? CATEGORY_LABELS_AR : CATEGORY_LABELS_EN;

  // 1. Universities (uses active reference records already loaded from Supabase into AppContext)
  if (req.domain === 'universities') {
    const matched = universities.filter((u) => {
      if (req.governorateId && u.governorate_id !== req.governorateId && !u.is_virtual) {
        return false;
      }
      const gov = u.governorate_id ? govMap.get(u.governorate_id) : undefined;
      return matchesSearchTerm(req.searchTerm, [
        u.name_ar,
        u.name_en,
        u.code,
        gov?.name_ar,
        gov?.name_en,
      ]);
    });

    const routeLabel = lang === 'ar' ? 'فتح قسم الجامعات' : 'Open Universities';
    const durationMs = Math.round(performance.now() - t0);

    if (matched.length === 0) {
      const reply =
        lang === 'ar'
          ? 'لم أجد جامعات مطابقة لبحثك حالياً.'
          : 'No matching universities were found right now.';
      return {
        status: 'empty',
        domain: 'universities',
        reply,
        spokenSummary: reply,
        cards: [],
        totalCount: 0,
        route: 'universities',
        routeLabel,
        durationMs,
      };
    }

    const cards: AssistantSearchCard[] = matched.slice(0, MAX_CARDS).map((u) => {
      const gov = u.governorate_id ? govMap.get(u.governorate_id) : undefined;
      const facCount = faculties.filter((f) => f.university_id === u.id).length;
      const loc = u.is_virtual
        ? lang === 'ar'
          ? 'تعليم عن بُعد'
          : 'Online'
        : gov
          ? lang === 'ar'
            ? gov.name_ar
            : gov.name_en
          : undefined;
      return {
        id: u.id,
        kind: 'university',
        title: lang === 'ar' ? u.name_ar : u.name_en || u.name_ar,
        categoryLabel:
          lang === 'ar'
            ? UNIVERSITY_TYPE_AR[u.institution_type]
            : UNIVERSITY_TYPE_EN[u.institution_type],
        location: loc,
        badge:
          facCount > 0
            ? lang === 'ar'
              ? `${facCount} كليات`
              : `${facCount} faculties`
            : undefined,
        route: 'universities',
        routeLabel: lang === 'ar' ? 'عرض التفاصيل' : 'View Details',
        governorateId: u.governorate_id || undefined,
      };
    });

    const sampleNames = cards
      .slice(0, 3)
      .map((c) => c.title)
      .join(lang === 'ar' ? '، ' : ', ');
    const reply =
      lang === 'ar'
        ? `وجدت ${matched.length} مؤسسة تعليمية مسجلة${req.governorateName ? ` في ${req.governorateName}` : ''}. أبرزها: ${sampleNames}.`
        : `Found ${matched.length} registered institutions${req.governorateName ? ` in ${req.governorateName}` : ''}. Top results: ${sampleNames}.`;

    return {
      status: 'ok',
      domain: 'universities',
      reply,
      spokenSummary: reply,
      cards,
      totalCount: matched.length,
      route: 'universities',
      routeLabel,
      durationMs,
    };
  }

  // Guard live Supabase-backed domains
  if (!isBackendConfigured) {
    const reply =
      lang === 'ar'
        ? 'هذه الخدمة غير متاحة حالياً، لذلك لا يمكن جلب السجلات المباشرة في الوقت الحالي.'
        : 'This service is currently unavailable, so live records cannot be loaded right now.';
    const route: RouteId =
      req.domain === 'offers' ? 'offers' : req.domain === 'news' ? 'news' : 'directory';
    const routeLabel =
      lang === 'ar'
        ? req.domain === 'offers'
          ? 'تصفح العروض'
          : req.domain === 'news'
            ? 'فتح الأخبار'
            : 'فتح دليل الطالب'
        : req.domain === 'offers'
          ? 'Browse Offers'
          : req.domain === 'news'
            ? 'Open News'
            : 'Open Student Directory';
    return {
      status: 'unavailable',
      domain: req.domain,
      reply,
      spokenSummary: reply,
      cards: [],
      totalCount: 0,
      route,
      routeLabel,
      durationMs: Math.round(performance.now() - t0),
    };
  }

  // 2. Approved Offers (live Supabase via existing dataService.fetchApprovedOffers)
  if (req.domain === 'offers') {
    const routeLabel = lang === 'ar' ? 'تصفح كل العروض' : 'Browse All Offers';
    try {
      const validOfferCats = req.categories.filter(
        (c): c is OfferCategory => c !== 'stores' && c !== 'universities'
      );
      const rows = await fetchApprovedOffers({
        category: validOfferCats.length === 1 ? validOfferCats[0] : 'all',
        governorateId: req.governorateId || 'all',
        throwOnError: true,
      });

      const matched = rows.filter((o) => {
        if (validOfferCats.length > 1 && !validOfferCats.includes(o.category)) {
          return false;
        }
        return matchesSearchTerm(req.searchTerm, [
          o.title_ar,
          o.title_en,
          o.description_ar,
          o.description_en,
          o.business?.name_ar,
          o.business?.name_en,
          o.governorate?.name_ar,
          o.governorate?.name_en,
        ]);
      });

      const durationMs = Math.round(performance.now() - t0);
      if (matched.length === 0) {
        const reply =
          lang === 'ar'
            ? 'لا توجد عروض معتمدة مطابقة لبحثك حالياً في طلاب برو.'
            : 'No approved offers match your search in TULLAB PRO right now.';
        return {
          status: 'empty',
          domain: 'offers',
          reply,
          spokenSummary: reply,
          cards: [],
          totalCount: 0,
          route: 'offers',
          routeLabel,
          durationMs,
        };
      }

      const cards: AssistantSearchCard[] = matched.slice(0, MAX_CARDS).map((o) => {
        const locParts = [
          o.governorate ? (lang === 'ar' ? o.governorate.name_ar : o.governorate.name_en) : '',
          o.business ? (lang === 'ar' ? o.business.name_ar : o.business.name_en || o.business.name_ar) : '',
        ].filter(Boolean);
        return {
          id: o.id,
          kind: 'offer',
          title: lang === 'ar' ? o.title_ar : o.title_en || o.title_ar,
          categoryLabel: catLabels[o.category],
          description: (lang === 'ar' ? o.description_ar : o.description_en || o.description_ar)?.slice(0, 110),
          location: locParts.length > 0 ? locParts.join(' · ') : o.address_ar || undefined,
          imageUrl: safeImage(o.image_url || o.business?.logo_url),
          badge: o.discount_label,
          route: 'offers',
          routeLabel: lang === 'ar' ? 'عرض التفاصيل' : 'View Details',
          offerCategory: o.category,
        };
      });

      const sampleNames = cards
        .slice(0, 3)
        .map((c) => c.title)
        .join(lang === 'ar' ? '، ' : ', ');
      const reply =
        lang === 'ar'
          ? `وجدت ${matched.length} عرضاً معتمداً متاحاً${req.governorateName ? ` في ${req.governorateName}` : ''}. أبرزها: ${sampleNames}.`
          : `Found ${matched.length} approved offers${req.governorateName ? ` in ${req.governorateName}` : ''}. Top results: ${sampleNames}.`;

      return {
        status: 'ok',
        domain: 'offers',
        reply,
        spokenSummary: reply,
        cards,
        totalCount: matched.length,
        route: 'offers',
        routeLabel,
        durationMs,
      };
    } catch {
      const reply =
        lang === 'ar'
          ? 'تعذر جلب العروض حالياً. يرجى المحاولة مجدداً أو فتح قسم العروض.'
          : 'Could not load offers right now. Please try again or open Offers.';
      return {
        status: 'error',
        domain: 'offers',
        reply,
        spokenSummary: reply,
        cards: [],
        totalCount: 0,
        route: 'offers',
        routeLabel,
        durationMs: Math.round(performance.now() - t0),
      };
    }
  }

  // 3. Published News (optional search support using existing dataService.fetchPublishedNews)
  if (req.domain === 'news') {
    const routeLabel = lang === 'ar' ? 'فتح الأخبار' : 'Open News';
    try {
      const rows = await fetchPublishedNews('all', 20, { throwOnError: true });
      const matched = rows.filter((n) =>
        matchesSearchTerm(req.searchTerm, [n.title_ar, n.title_en, n.summary_ar, n.summary_en])
      );
      const durationMs = Math.round(performance.now() - t0);
      if (matched.length === 0) {
        const reply =
          lang === 'ar'
            ? 'لا توجد أخبار منشورة مطابقة لبحثك حالياً.'
            : 'No published news matched your search right now.';
        return {
          status: 'empty',
          domain: 'news',
          reply,
          spokenSummary: reply,
          cards: [],
          totalCount: 0,
          route: 'news',
          routeLabel,
          durationMs,
        };
      }
      const cards: AssistantSearchCard[] = matched.slice(0, MAX_CARDS).map((n) => ({
        id: n.id,
        kind: 'news',
        title: lang === 'ar' ? n.title_ar : n.title_en || n.title_ar,
        categoryLabel: lang === 'ar' ? 'أخبار جامعية' : 'University News',
        description: (lang === 'ar' ? n.summary_ar : n.summary_en || n.summary_ar)?.slice(0, 110) || undefined,
        imageUrl: safeImage(n.cover_image_url),
        route: 'news',
        routeLabel: lang === 'ar' ? 'قراءة الخبر' : 'Read News',
      }));
      const reply =
        lang === 'ar'
          ? `وجدت ${matched.length} من الأخبار المنشورة في طلاب برو.`
          : `Found ${matched.length} published news items in TULLAB PRO.`;
      return {
        status: 'ok',
        domain: 'news',
        reply,
        spokenSummary: reply,
        cards,
        totalCount: matched.length,
        route: 'news',
        routeLabel,
        durationMs,
      };
    } catch {
      const reply =
        lang === 'ar'
          ? 'تعذر جلب الأخبار حالياً. يرجى المحاولة مجدداً.'
          : 'Could not load news right now. Please try again.';
      return {
        status: 'error',
        domain: 'news',
        reply,
        spokenSummary: reply,
        cards: [],
        totalCount: 0,
        route: 'news',
        routeLabel,
        durationMs: Math.round(performance.now() - t0),
      };
    }
  }

  // 4. Student Directory (live Supabase via existing dataService.fetchDirectoryListings)
  const routeLabel = lang === 'ar' ? 'فتح دليل الطالب' : 'Open Student Directory';
  try {
    const { listings } = await fetchDirectoryListings({
      category: req.categories.length === 1 ? req.categories[0] : 'all',
      governorateId: req.governorateId || 'all',
      includeInactive: false,
      throwOnError: true,
    });

    const activeListings = listings.filter((item) => item.is_active === true);
    const matched = activeListings.filter((item) => {
      if (req.categories.length > 1 && !req.categories.includes(item.category)) {
        return false;
      }
      return matchesSearchTerm(req.searchTerm, [
        item.name_ar,
        item.name_en,
        item.description_ar,
        item.description_en,
        item.address_ar,
        item.address_en,
        item.governorate?.name_ar,
        item.governorate?.name_en,
      ]);
    });

    const durationMs = Math.round(performance.now() - t0);
    if (matched.length === 0) {
      const catText =
        req.categories.length > 0 ? ` (${formatCategorySummary(req.categories, lang)})` : '';
      const reply =
        lang === 'ar'
          ? `لا توجد جهات مفعّلة مطابقة لبحثك${catText} حالياً في دليل الطالب.`
          : `No active listings match your search${catText} in the Student Directory right now.`;
      return {
        status: 'empty',
        domain: 'directory',
        reply,
        spokenSummary: reply,
        cards: [],
        totalCount: 0,
        route: 'directory',
        routeLabel,
        durationMs,
      };
    }

    const cards: AssistantSearchCard[] = matched.slice(0, MAX_CARDS).map((item) => {
      const govName = item.governorate
        ? lang === 'ar'
          ? item.governorate.name_ar
          : item.governorate.name_en
        : '';
      const addr = (lang === 'ar' ? item.address_ar : item.address_en || item.address_ar) || '';
      const loc = [govName, addr].filter(Boolean).join(' · ');
      const topOffer = item.linkedOffers?.[0];
      const isTest = item.name_ar?.includes('تجربة');
      const statusBadge = isTest
        ? lang === 'ar'
          ? 'تجربة'
          : 'Test'
        : undefined;
      const badgeParts = [topOffer?.discount_label, statusBadge].filter(Boolean);
      return {
        id: item.id,
        kind: 'business',
        title: lang === 'ar' ? item.name_ar : item.name_en || item.name_ar,
        categoryLabel: catLabels[item.category],
        description: (lang === 'ar' ? item.description_ar : item.description_en || item.description_ar)?.slice(0, 110) || undefined,
        location: loc || undefined,
        imageUrl: safeImage(item.cover_image_url || item.logo_url),
        badge: badgeParts.length > 0 ? badgeParts.join(' · ') : undefined,
        route: 'directory',
        routeLabel: lang === 'ar' ? 'عرض التفاصيل' : 'View Details',
        directoryCategory: item.category,
      };
    });

    const sampleNames = cards
      .slice(0, 3)
      .map((c) => c.title)
      .join(lang === 'ar' ? '، ' : ', ');
    const catText =
      req.categories.length > 0 ? ` (${formatCategorySummary(req.categories, lang)})` : '';
    const reply =
      lang === 'ar'
        ? `وجدت ${matched.length} جهة مفعّلة${catText}${req.governorateName ? ` في ${req.governorateName}` : ''}. أبرزها: ${sampleNames}.`
        : `Found ${matched.length} active listings${catText}${req.governorateName ? ` in ${req.governorateName}` : ''}. Top results: ${sampleNames}.`;

    return {
      status: 'ok',
      domain: 'directory',
      reply,
      spokenSummary: reply,
      cards,
      totalCount: matched.length,
      route: 'directory',
      routeLabel,
      durationMs,
    };
  } catch {
    const reply =
      lang === 'ar'
        ? 'تعذر البحث في دليل الطالب حالياً. يرجى المحاولة مجدداً أو فتح الدليل.'
        : 'Could not search the Student Directory right now. Please try again or open the directory.';
    return {
      status: 'error',
      domain: 'directory',
      reply,
      spokenSummary: reply,
      cards: [],
      totalCount: 0,
      route: 'directory',
      routeLabel,
      durationMs: Math.round(performance.now() - t0),
    };
  }
}
