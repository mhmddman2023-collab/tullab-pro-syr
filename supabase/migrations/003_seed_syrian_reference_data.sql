-- TULLAB PRO | طلاب برو
-- Migration 003: Real Syrian Reference Data ONLY
-- Contains the 14 Syrian governorates, known public universities, the Syrian Virtual University,
-- and recognized higher institutes. ZERO fake businesses, offers, news, or users.

-- 1. All 14 Syrian Governorates
insert into public.governorates (code, name_ar, name_en, sort_order) values
  ('DM', 'دمشق', 'Damascus', 1),
  ('RD', 'ريف دمشق', 'Rif Dimashq', 2),
  ('HL', 'حلب', 'Aleppo', 3),
  ('HM', 'حمص', 'Homs', 4),
  ('HA', 'حماة', 'Hama', 5),
  ('LA', 'اللاذقية', 'Latakia', 6),
  ('TA', 'طرطوس', 'Tartus', 7),
  ('ID', 'إدلب', 'Idlib', 8),
  ('DR', 'درعا', 'Daraa', 9),
  ('SW', 'السويداء', 'As-Suwayda', 10),
  ('QN', 'القنيطرة', 'Quneitra', 11),
  ('DZ', 'دير الزور', 'Deir ez-Zor', 12),
  ('RA', 'الرقة', 'Raqqa', 13),
  ('HS', 'الحسكة', 'Al-Hasakah', 14)
on conflict (code) do nothing;

-- 2. Syrian Public Universities, Syrian Virtual University, and Higher Institutes
insert into public.universities (code, governorate_id, name_ar, name_en, institution_type, is_virtual, sort_order)
select v.code, g.id, v.name_ar, v.name_en, v.institution_type, v.is_virtual, v.sort_order
from (values
  ('DU', 'DM', 'جامعة دمشق', 'Damascus University', 'public_university', false, 1),
  ('AU', 'HL', 'جامعة حلب', 'University of Aleppo', 'public_university', false, 2),
  ('TU', 'LA', 'جامعة تشرين', 'Tishreen University', 'public_university', false, 3),
  ('BU', 'HM', 'جامعة البعث', 'Al-Baath University', 'public_university', false, 4),
  ('HU', 'HA', 'جامعة حماة', 'Hama University', 'public_university', false, 5),
  ('TAU', 'TA', 'جامعة طرطوس', 'Tartus University', 'public_university', false, 6),
  ('FU', 'DZ', 'جامعة الفرات', 'Al-Furat University', 'public_university', false, 7),
  ('IU', 'ID', 'جامعة إدلب', 'Idlib University', 'public_university', false, 8),
  ('SVU', 'DM', 'الجامعة الافتراضية السورية', 'Syrian Virtual University', 'virtual_university', true, 9),
  ('HIAST', 'DM', 'المعهد العالي للعلوم التطبيقية والتكنولوجيا', 'Higher Institute for Applied Sciences and Technology', 'higher_institute', false, 10),
  ('HIBA', 'DM', 'المعهد العالي لإدارة الأعمال', 'Higher Institute of Business Administration', 'higher_institute', false, 11),
  ('HINL', 'DM', 'المعهد العالي للغات', 'Higher Institute of Languages', 'higher_institute', false, 12),
  ('HIDA', 'DM', 'المعهد العالي للفنون المسرحية', 'Higher Institute of Dramatic Arts', 'higher_institute', false, 13),
  ('HIM', 'DM', 'المعهد العالي للموسيقا', 'Higher Institute of Music', 'higher_institute', false, 14),
  ('NID', 'DM', 'المعهد الوطني للإدارة العامة', 'National Institute of Public Administration', 'higher_institute', false, 15)
) as v(code, gov_code, name_ar, name_en, institution_type, is_virtual, sort_order)
join public.governorates g on g.code = v.gov_code
on conflict (code) do nothing;

-- 3. Core Standard Faculties linked to Damascus University as baseline (expandable per university via admin)
insert into public.faculties (university_id, name_ar, name_en)
select u.id, f.name_ar, f.name_en
from public.universities u
cross join (values
  ('الطب البشري', 'Human Medicine'),
  ('طب الأسنان', 'Dentistry'),
  ('الصيدلة', 'Pharmacy'),
  ('الهندسة المعلوماتية', 'Informatics Engineering'),
  ('الهندسة المدنية', 'Civil Engineering'),
  ('الهندسة المعمارية', 'Architecture'),
  ('الهندسة الميكانيكية والكهربائية', 'Mechanical & Electrical Engineering'),
  ('الحقوق', 'Law'),
  ('الاقتصاد', 'Economics'),
  ('العلوم', 'Sciences'),
  ('الآداب والعلوم الإنسانية', 'Arts & Humanities'),
  ('التربية', 'Education'),
  ('الهندسة الزراعية', 'Agricultural Engineering')
) as f(name_ar, name_en)
where u.code in ('DU', 'AU', 'TU', 'BU', 'HU', 'TAU', 'FU')
and not exists (
  select 1 from public.faculties existing
  where existing.university_id = u.id and existing.name_ar = f.name_ar
);
