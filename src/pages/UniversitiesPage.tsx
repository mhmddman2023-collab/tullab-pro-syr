import { useEffect, useMemo, useState } from 'react';
import { GraduationCap, MapPin, Search, Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function UniversitiesPage() {
  const { t, lang, governorates, universities, faculties, universitiesIntent, clearUniversitiesIntent } = useApp();
  const [selectedGov, setSelectedGov] = useState<string>(universitiesIntent?.governorateId ?? 'all');
  const [search, setSearch] = useState(universitiesIntent?.searchQuery ?? '');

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

  const filteredInstitutions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return universities.filter((u) => {
      if (selectedGov !== 'all' && u.governorate_id !== selectedGov && !u.is_virtual) {
        return false;
      }
      if (!q) return true;
      return (
        u.name_ar.toLowerCase().includes(q) ||
        u.name_en.toLowerCase().includes(q) ||
        u.code.toLowerCase().includes(q)
      );
    });
  }, [universities, selectedGov, search]);

  const govById = useMemo(() => {
    const map = new Map<string, { ar: string; en: string }>();
    for (const g of governorates) {
      map.set(g.id, { ar: g.name_ar, en: g.name_en });
    }
    return map;
  }, [governorates]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.universities.title}
        </h1>
        <p className="text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1">
          {t.universities.subtitle}
        </p>
      </div>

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
          className="w-full min-h-[46px] ps-10 pe-4 rounded-2xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] text-sm focus:outline-none focus:ring-2 focus:ring-[#4F2987]/40"
        />
      </div>

      {/* Institutions Grid */}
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
              const gov = uni.governorate_id ? govById.get(uni.governorate_id) : null;
              const facCount = faculties.filter((f) => f.university_id === uni.id).length;
              return (
                <div
                  key={uni.id}
                  className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
                      {uni.is_virtual ? (
                        <Globe className="w-5 h-5" />
                      ) : (
                        <GraduationCap className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] leading-snug">
                        {lang === 'ar' ? uni.name_ar : uni.name_en}
                      </h3>
                      <p className="text-xs text-[#6D6282] dark:text-[#ACA0C3] mt-0.5">
                        {t.universities.types[uni.institution_type]}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#5C5172] dark:text-[#B8AECB] pt-2 border-t border-[#F0ECF7] dark:border-[#281F3D]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#4F2987] dark:text-[#E4C981]" />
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
                    {facCount > 0 && (
                      <span className="tabular-nums">
                        {facCount} {t.universities.facultiesCount}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
