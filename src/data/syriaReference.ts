import type { Governorate, University, Faculty } from '../types';

// Real official reference data for the 14 Syrian governorates, public universities,
// Syrian Virtual University, and recognized higher institutes.
// Used directly for cascading registration & discovery selectors when the remote database
// has not yet been connected or populated. Contains ZERO fake offers, news, businesses, or users.

export const SYRIAN_GOVERNORATES: Governorate[] = [
  { id: 'gov-dm', code: 'DM', name_ar: 'دمشق', name_en: 'Damascus', sort_order: 1 },
  { id: 'gov-rd', code: 'RD', name_ar: 'ريف دمشق', name_en: 'Rif Dimashq', sort_order: 2 },
  { id: 'gov-hl', code: 'HL', name_ar: 'حلب', name_en: 'Aleppo', sort_order: 3 },
  { id: 'gov-hm', code: 'HM', name_ar: 'حمص', name_en: 'Homs', sort_order: 4 },
  { id: 'gov-ha', code: 'HA', name_ar: 'حماة', name_en: 'Hama', sort_order: 5 },
  { id: 'gov-la', code: 'LA', name_ar: 'اللاذقية', name_en: 'Latakia', sort_order: 6 },
  { id: 'gov-ta', code: 'TA', name_ar: 'طرطوس', name_en: 'Tartus', sort_order: 7 },
  { id: 'gov-id', code: 'ID', name_ar: 'إدلب', name_en: 'Idlib', sort_order: 8 },
  { id: 'gov-dr', code: 'DR', name_ar: 'درعا', name_en: 'Daraa', sort_order: 9 },
  { id: 'gov-sw', code: 'SW', name_ar: 'السويداء', name_en: 'As-Suwayda', sort_order: 10 },
  { id: 'gov-qn', code: 'QN', name_ar: 'القنيطرة', name_en: 'Quneitra', sort_order: 11 },
  { id: 'gov-dz', code: 'DZ', name_ar: 'دير الزور', name_en: 'Deir ez-Zor', sort_order: 12 },
  { id: 'gov-ra', code: 'RA', name_ar: 'الرقة', name_en: 'Raqqa', sort_order: 13 },
  { id: 'gov-hs', code: 'HS', name_ar: 'الحسكة', name_en: 'Al-Hasakah', sort_order: 14 },
];

export const SYRIAN_UNIVERSITIES: University[] = [
  { id: 'uni-du', governorate_id: 'gov-dm', code: 'DU', name_ar: 'جامعة دمشق', name_en: 'Damascus University', institution_type: 'public_university', is_virtual: false, sort_order: 1 },
  { id: 'uni-au', governorate_id: 'gov-hl', code: 'AU', name_ar: 'جامعة حلب', name_en: 'University of Aleppo', institution_type: 'public_university', is_virtual: false, sort_order: 2 },
  { id: 'uni-tu', governorate_id: 'gov-la', code: 'TU', name_ar: 'جامعة تشرين', name_en: 'Tishreen University', institution_type: 'public_university', is_virtual: false, sort_order: 3 },
  { id: 'uni-bu', governorate_id: 'gov-hm', code: 'BU', name_ar: 'جامعة البعث', name_en: 'Al-Baath University', institution_type: 'public_university', is_virtual: false, sort_order: 4 },
  { id: 'uni-hu', governorate_id: 'gov-ha', code: 'HU', name_ar: 'جامعة حماة', name_en: 'Hama University', institution_type: 'public_university', is_virtual: false, sort_order: 5 },
  { id: 'uni-tau', governorate_id: 'gov-ta', code: 'TAU', name_ar: 'جامعة طرطوس', name_en: 'Tartus University', institution_type: 'public_university', is_virtual: false, sort_order: 6 },
  { id: 'uni-fu', governorate_id: 'gov-dz', code: 'FU', name_ar: 'جامعة الفرات', name_en: 'Al-Furat University', institution_type: 'public_university', is_virtual: false, sort_order: 7 },
  { id: 'uni-iu', governorate_id: 'gov-id', code: 'IU', name_ar: 'جامعة إدلب', name_en: 'Idlib University', institution_type: 'public_university', is_virtual: false, sort_order: 8 },
  { id: 'uni-svu', governorate_id: 'gov-dm', code: 'SVU', name_ar: 'الجامعة الافتراضية السورية', name_en: 'Syrian Virtual University', institution_type: 'virtual_university', is_virtual: true, sort_order: 9 },
  { id: 'uni-hiast', governorate_id: 'gov-dm', code: 'HIAST', name_ar: 'المعهد العالي للعلوم التطبيقية والتكنولوجيا', name_en: 'Higher Institute for Applied Sciences and Technology', institution_type: 'higher_institute', is_virtual: false, sort_order: 10 },
  { id: 'uni-hiba', governorate_id: 'gov-dm', code: 'HIBA', name_ar: 'المعهد العالي لإدارة الأعمال', name_en: 'Higher Institute of Business Administration', institution_type: 'higher_institute', is_virtual: false, sort_order: 11 },
  { id: 'uni-hinl', governorate_id: 'gov-dm', code: 'HINL', name_ar: 'المعهد العالي للغات', name_en: 'Higher Institute of Languages', institution_type: 'higher_institute', is_virtual: false, sort_order: 12 },
  { id: 'uni-hida', governorate_id: 'gov-dm', code: 'HIDA', name_ar: 'المعهد العالي للفنون المسرحية', name_en: 'Higher Institute of Dramatic Arts', institution_type: 'higher_institute', is_virtual: false, sort_order: 13 },
  { id: 'uni-him', governorate_id: 'gov-dm', code: 'HIM', name_ar: 'المعهد العالي للموسيقا', name_en: 'Higher Institute of Music', institution_type: 'higher_institute', is_virtual: false, sort_order: 14 },
  { id: 'uni-nid', governorate_id: 'gov-dm', code: 'NID', name_ar: 'المعهد الوطني للإدارة العامة', name_en: 'National Institute of Public Administration', institution_type: 'higher_institute', is_virtual: false, sort_order: 15 },
];

const CORE_FACULTY_NAMES = [
  { ar: 'الطب البشري', en: 'Human Medicine' },
  { ar: 'طب الأسنان', en: 'Dentistry' },
  { ar: 'الصيدلة', en: 'Pharmacy' },
  { ar: 'الهندسة المعلوماتية', en: 'Informatics Engineering' },
  { ar: 'الهندسة المدنية', en: 'Civil Engineering' },
  { ar: 'الهندسة المعمارية', en: 'Architecture' },
  { ar: 'الهندسة الميكانيكية والكهربائية', en: 'Mechanical & Electrical Engineering' },
  { ar: 'الحقوق', en: 'Law' },
  { ar: 'الاقتصاد', en: 'Economics' },
  { ar: 'العلوم', en: 'Sciences' },
  { ar: 'الآداب والعلوم الإنسانية', en: 'Arts & Humanities' },
  { ar: 'التربية', en: 'Education' },
  { ar: 'الهندسة الزراعية', en: 'Agricultural Engineering' },
];

export const DEFAULT_FACULTIES: Faculty[] = SYRIAN_UNIVERSITIES.filter(
  (u) => u.institution_type === 'public_university'
).flatMap((u) =>
  CORE_FACULTY_NAMES.map((f, idx) => ({
    id: `fac-${u.code.toLowerCase()}-${idx + 1}`,
    university_id: u.id,
    name_ar: f.ar,
    name_en: f.en,
  }))
);
