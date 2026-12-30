import type { Language } from '../types';

export type DayKey =
  | 'saturday'
  | 'sunday'
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday';

export interface OpeningHoursShift {
  open?: string | null;
  close?: string | null;
  open_time?: string | null;
  close_time?: string | null;
  opening_time?: string | null;
  closing_time?: string | null;
  from?: string | null;
  to?: string | null;
  start?: string | null;
  end?: string | null;
  closed?: boolean | null;
  is_closed?: boolean | null;
  isClosed?: boolean | null;
  is_open?: boolean | null;
  isOpen?: boolean | null;
  enabled?: boolean | null;
  active?: boolean | null;
  label?: string | null;
  text?: string | null;
  hours?: string | null;
}

export type OpeningHoursDayEntry =
  | OpeningHoursShift
  | OpeningHoursShift[]
  | string
  | boolean
  | null
  | undefined;

export type BusinessOpeningHours = Partial<Record<DayKey, OpeningHoursDayEntry>> & {
  [key: string]: OpeningHoursDayEntry;
};

export interface ParsedOpeningHoursDay {
  key: DayKey;
  label: string;
  isToday: boolean;
  status: 'open' | 'closed' | 'unspecified';
  /** Time range string (e.g. "09:00 AM – 11:00 PM") when status is 'open', or localized status label otherwise. */
  display: string;
  /** Multiple shift strings when a day defines more than one interval. */
  ranges: string[];
}

export interface ParsedBusinessOpeningHours {
  hasAnyHours: boolean;
  days: ParsedOpeningHoursDay[];
}

export const ORDERED_DAYS: ReadonlyArray<{
  key: DayKey;
  jsDay: number;
  ar: string;
  en: string;
}> = [
  { key: 'saturday', jsDay: 6, ar: 'السبت', en: 'Saturday' },
  { key: 'sunday', jsDay: 0, ar: 'الأحد', en: 'Sunday' },
  { key: 'monday', jsDay: 1, ar: 'الاثنين', en: 'Monday' },
  { key: 'tuesday', jsDay: 2, ar: 'الثلاثاء', en: 'Tuesday' },
  { key: 'wednesday', jsDay: 3, ar: 'الأربعاء', en: 'Wednesday' },
  { key: 'thursday', jsDay: 4, ar: 'الخميس', en: 'Thursday' },
  { key: 'friday', jsDay: 5, ar: 'الجمعة', en: 'Friday' },
];

const DAY_ALIAS_TO_KEY: Record<string, DayKey> = {
  // English full & abbreviated
  saturday: 'saturday',
  sat: 'saturday',
  sunday: 'sunday',
  sun: 'sunday',
  monday: 'monday',
  mon: 'monday',
  tuesday: 'tuesday',
  tue: 'tuesday',
  tues: 'tuesday',
  wednesday: 'wednesday',
  wed: 'wednesday',
  thursday: 'thursday',
  thu: 'thursday',
  thur: 'thursday',
  thurs: 'thursday',
  friday: 'friday',
  fri: 'friday',
  // Arabic aliases
  السبت: 'saturday',
  سبت: 'saturday',
  الأحد: 'sunday',
  الاحد: 'sunday',
  أحد: 'sunday',
  احد: 'sunday',
  الاثنين: 'monday',
  الإثنين: 'monday',
  اثنين: 'monday',
  إثنين: 'monday',
  الثلاثاء: 'tuesday',
  ثلاثاء: 'tuesday',
  الأربعاء: 'wednesday',
  الاربعاء: 'wednesday',
  أربعاء: 'wednesday',
  اربعاء: 'wednesday',
  الخميس: 'thursday',
  خميس: 'thursday',
  الجمعة: 'friday',
  جمعة: 'friday',
};

const CLOSED_STRINGS = new Set([
  'closed',
  'close',
  'off',
  'day off',
  'holiday',
  'none',
  'مغلق',
  'مغلقة',
  'عطلة',
  'اجازة',
  'إجازة',
  'مقفل',
]);

const OPEN_24H_STRINGS = new Set([
  '24h',
  '24 hours',
  'open 24 hours',
  '24/7',
  '24 ساعة',
  'مفتوح 24 ساعة',
  'مفتوح على مدار الساعة',
]);

function normalizeDayKey(rawKey: string): DayKey | null {
  const cleaned = rawKey.trim().toLowerCase().replace(/[.:_]+/g, '');
  return DAY_ALIAS_TO_KEY[cleaned] ?? DAY_ALIAS_TO_KEY[rawKey.trim()] ?? null;
}

function coerceJsonObject(raw: unknown): Record<string, unknown> | null {
  let current: unknown = raw;
  for (let depth = 0; depth < 2; depth += 1) {
    if (typeof current === 'string') {
      const trimmed = current.trim();
      if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
      try {
        current = JSON.parse(trimmed);
      } catch {
        return null;
      }
      continue;
    }
    break;
  }

  if (current && typeof current === 'object' && !Array.isArray(current)) {
    return current as Record<string, unknown>;
  }
  return null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Formats a 24-hour time string (e.g. "09:00", "09:00:00", "23:30") to 12-hour
 * localized format ("09:00 ص" / "11:30 م" in AR, "09:00 AM" / "11:30 PM" in EN).
 * Strings that already include AM/PM or Arabic period markers are preserved as-is.
 */
export function formatTimeLabel(raw: string, lang: Language): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Already contains a 12-hour marker — preserve the admin's formatted text.
  if (/(am|pm|ص|م|صباحاً|صباحا|مساءً|مساء)/i.test(trimmed)) {
    return trimmed;
  }

  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return trimmed;

  const hour24 = Number.parseInt(match[1], 10);
  const minute = match[2];
  if (!Number.isFinite(hour24) || hour24 < 0 || hour24 > 24) return trimmed;

  const normalizedHour24 = hour24 === 24 ? 0 : hour24;
  const isPM = normalizedHour24 >= 12;
  const hour12 = normalizedHour24 % 12 === 0 ? 12 : normalizedHour24 % 12;
  const hh = String(hour12).padStart(2, '0');
  const suffix = lang === 'ar' ? (isPM ? 'م' : 'ص') : isPM ? 'PM' : 'AM';
  return `${hh}:${minute} ${suffix}`;
}

function getClosedLabel(lang: Language): string {
  return lang === 'ar' ? 'مغلق' : 'Closed';
}

function getUnspecifiedLabel(lang: Language): string {
  return lang === 'ar' ? 'غير محدد' : 'Not specified';
}

function getOpen24hLabel(lang: Language): string {
  return lang === 'ar' ? 'مفتوح 24 ساعة' : 'Open 24 hours';
}

function parseTimeRangeString(
  raw: string,
  lang: Language,
): { status: 'open' | 'closed' | 'unspecified'; ranges: string[] } {
  const trimmed = raw.trim();
  if (!trimmed) return { status: 'unspecified', ranges: [] };

  const lower = trimmed.toLowerCase();
  if (CLOSED_STRINGS.has(lower) || CLOSED_STRINGS.has(trimmed)) {
    return { status: 'closed', ranges: [] };
  }
  if (OPEN_24H_STRINGS.has(lower) || OPEN_24H_STRINGS.has(trimmed)) {
    return { status: 'open', ranges: [getOpen24hLabel(lang)] };
  }

  // Handle "09:00 - 23:00", "09:00–23:00", "09:00 to 23:00", "09:00 - 13:00, 16:00 - 22:00"
  const parts = trimmed
    .split(/\s*[,،;]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const formattedRanges: string[] = [];
  for (const part of parts) {
    const pair = part.split(/\s*(?:[-–—]|\bto\b|\bإلى\b|\bالى\b)\s*/i);
    if (pair.length === 2 && pair[0].trim() && pair[1].trim()) {
      const start = formatTimeLabel(pair[0], lang);
      const end = formatTimeLabel(pair[1], lang);
      formattedRanges.push(`${start} – ${end}`);
    } else {
      formattedRanges.push(formatTimeLabel(part, lang));
    }
  }

  if (formattedRanges.length === 0) return { status: 'unspecified', ranges: [] };
  return { status: 'open', ranges: formattedRanges };
}

function pickFirstString(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

function parseSingleEntry(
  entry: unknown,
  lang: Language,
): { status: 'open' | 'closed' | 'unspecified'; ranges: string[] } {
  if (entry === null || entry === undefined) {
    return { status: 'unspecified', ranges: [] };
  }

  if (typeof entry === 'boolean') {
    return entry
      ? { status: 'unspecified', ranges: [] }
      : { status: 'closed', ranges: [] };
  }

  if (typeof entry === 'string') {
    return parseTimeRangeString(entry, lang);
  }

  if (Array.isArray(entry)) {
    const ranges: string[] = [];
    let sawClosed = false;
    for (const item of entry) {
      const parsed = parseSingleEntry(item, lang);
      if (parsed.status === 'open') {
        ranges.push(...parsed.ranges);
      } else if (parsed.status === 'closed') {
        sawClosed = true;
      }
    }
    if (ranges.length > 0) return { status: 'open', ranges };
    if (sawClosed) return { status: 'closed', ranges: [] };
    return { status: 'unspecified', ranges: [] };
  }

  if (isPlainObject(entry)) {
    if (
      entry.closed === true ||
      entry.is_closed === true ||
      entry.isClosed === true ||
      entry.is_open === false ||
      entry.isOpen === false ||
      entry.enabled === false ||
      entry.active === false
    ) {
      return { status: 'closed', ranges: [] };
    }

    if (Array.isArray(entry.shifts) || Array.isArray(entry.periods) || Array.isArray(entry.slots)) {
      const nested = entry.shifts ?? entry.periods ?? entry.slots;
      return parseSingleEntry(nested, lang);
    }

    const openStr = pickFirstString(entry, ['open', 'open_time', 'opening_time', 'from', 'start']);
    const closeStr = pickFirstString(entry, ['close', 'close_time', 'closing_time', 'to', 'end']);

    if (openStr && closeStr) {
      return {
        status: 'open',
        ranges: [`${formatTimeLabel(openStr, lang)} – ${formatTimeLabel(closeStr, lang)}`],
      };
    }

    const combinedStr = pickFirstString(entry, ['hours', 'label', 'text', 'value', 'time']);
    if (combinedStr) {
      return parseTimeRangeString(combinedStr, lang);
    }

    if (openStr) {
      return { status: 'open', ranges: [formatTimeLabel(openStr, lang)] };
    }
    if (closeStr) {
      return { status: 'open', ranges: [formatTimeLabel(closeStr, lang)] };
    }
  }

  return { status: 'unspecified', ranges: [] };
}

/**
 * Safely parses a `businesses.opening_hours` JSONB payload into an ordered
 * 7-day weekly schedule (Saturday → Friday). Supports common admin-dashboard
 * JSON structures without mutating or inventing a write schema.
 */
export function parseBusinessOpeningHours(
  raw: unknown,
  lang: Language,
  todayJsDay: number = new Date().getDay(),
): ParsedBusinessOpeningHours {
  const obj = coerceJsonObject(raw);
  if (!obj) {
    return { hasAnyHours: false, days: [] };
  }

  const normalizedMap = new Map<DayKey, unknown>();
  for (const [rawKey, value] of Object.entries(obj)) {
    const dayKey = normalizeDayKey(rawKey);
    if (dayKey && !normalizedMap.has(dayKey)) {
      normalizedMap.set(dayKey, value);
    }
  }

  if (normalizedMap.size === 0) {
    return { hasAnyHours: false, days: [] };
  }

  let hasAnyMeaningfulDay = false;
  const days: ParsedOpeningHoursDay[] = ORDERED_DAYS.map((meta) => {
    const parsed = parseSingleEntry(normalizedMap.get(meta.key), lang);
    if (parsed.status !== 'unspecified') {
      hasAnyMeaningfulDay = true;
    }

    let display: string;
    if (parsed.status === 'open') {
      display = parsed.ranges.join(' / ');
    } else if (parsed.status === 'closed') {
      display = getClosedLabel(lang);
    } else {
      display = getUnspecifiedLabel(lang);
    }

    return {
      key: meta.key,
      label: lang === 'ar' ? meta.ar : meta.en,
      isToday: meta.jsDay === todayJsDay,
      status: parsed.status,
      display,
      ranges: parsed.ranges,
    };
  });

  if (!hasAnyMeaningfulDay) {
    return { hasAnyHours: false, days: [] };
  }

  return {
    hasAnyHours: true,
    days,
  };
}
