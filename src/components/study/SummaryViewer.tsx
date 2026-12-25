import React, { useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ClipboardCheck,
  Copy,
  FileDown,
  Loader2,
  Printer,
  Share2,
} from 'lucide-react';
import type { Language } from '../../types';
import {
  copySummaryText,
  downloadSummaryAsPdf,
  printSummary,
  shareSummaryNative,
  type ExportableSummary,
} from '../../utils/summaryExport';

interface SummaryViewerProps {
  summary: ExportableSummary;
  uiLang: Language;
  storageBadge?: 'cloud' | 'local' | 'unsaved';
  saving?: boolean;
  onSave?: () => void;
  onGenerateQuiz?: () => void;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

type SectionFilter =
  | 'all'
  | 'overview'
  | 'ideas'
  | 'sections'
  | 'concepts'
  | 'glossary'
  | 'tips'
  | 'practice';

export function SummaryViewer({
  summary,
  uiLang,
  storageBadge = 'unsaved',
  saving = false,
  onSave,
  onGenerateQuiz,
  onNotify,
}: SummaryViewerProps) {
  const isAr = uiLang === 'ar';
  const isContentAr = summary.language === 'ar';
  const [activeFilter, setActiveFilter] = useState<SectionFilter>('all');
  const [copied, setCopied] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const handleCopy = async () => {
    try {
      await copySummaryText(summary);
      setCopied(true);
      onNotify(
        isAr ? 'تم نسخ نص الملخص بنجاح.' : 'Summary text copied to clipboard.',
        'success'
      );
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify(
        isAr ? 'تعذر نسخ الملخص حالياً.' : 'Could not copy the summary.',
        'error'
      );
    }
  };

  const handleShare = async () => {
    try {
      const outcome = await shareSummaryNative(summary);
      if (outcome === 'copied') {
        onNotify(
          isAr
            ? 'المشاركة المباشرة غير متاحة، تم نسخ الملخص للمشاركة.'
            : 'Native share is unavailable; summary copied instead.',
          'info'
        );
      } else {
        onNotify(isAr ? 'تمت مشاركة الملخص.' : 'Summary shared.', 'success');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      onNotify(
        isAr ? 'تعذرت مشاركة الملخص.' : 'Could not share the summary.',
        'error'
      );
    }
  };

  const handlePrint = () => {
    try {
      printSummary(summary);
    } catch {
      onNotify(
        isAr ? 'تعذر فتح نافذة الطباعة.' : 'Could not open print dialog.',
        'error'
      );
    }
  };

  const handlePdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      await downloadSummaryAsPdf(summary);
      onNotify(
        isAr ? 'تم تحميل ملف PDF بنجاح.' : 'PDF downloaded successfully.',
        'success'
      );
    } catch (err) {
      console.error('PDF export error:', err);
      onNotify(
        isAr
          ? 'تعذر إنشاء ملف PDF. يمكنك استخدام خيار الطباعة كبديل.'
          : 'Could not generate PDF. You can use Print as an alternative.',
        'error'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const filterChips: Array<{ id: SectionFilter; label: string }> = [
    { id: 'all', label: isAr ? 'الكل' : 'All' },
    { id: 'overview', label: isAr ? 'نظرة عامة' : 'Overview' },
    { id: 'ideas', label: isAr ? 'النقاط الرئيسية' : 'Key Points' },
    { id: 'sections', label: isAr ? 'الأقسام' : 'Sections' },
    { id: 'concepts', label: isAr ? 'التعريفات' : 'Definitions' },
    { id: 'glossary', label: isAr ? 'المسرد' : 'Glossary' },
    { id: 'tips', label: isAr ? 'نصائح الدراسة' : 'Study Tips' },
    { id: 'practice', label: isAr ? 'أسئلة تدريبية' : 'Practice Q&A' },
  ];

  const show = (id: Exclude<SectionFilter, 'all'>) =>
    activeFilter === 'all' || activeFilter === id;

  return (
    <article
      className="bg-white dark:bg-[#191327] rounded-3xl p-5 sm:p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-5 animate-fade-up"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 pb-4 border-b border-[#EFEAF6] dark:border-[#2A2040]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1 min-w-0 flex-1" dir={isContentAr ? 'rtl' : 'ltr'}>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {summary.subject && (
                <span className="px-2.5 py-1 rounded-lg bg-[#EFE9F9] dark:bg-[#2B1F46] text-[#4F2987] dark:text-[#E4C981]">
                  {summary.subject}
                </span>
              )}
              <span className="px-2.5 py-1 rounded-lg bg-[#F5F2FA] dark:bg-[#221A34] text-[#5C5172] dark:text-[#BEB4D2]">
                {summary.language === 'ar' ? 'العربية' : 'English'}
              </span>
              {storageBadge === 'cloud' && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                  {isAr ? 'محفوظ في حسابك' : 'Synced to account'}
                </span>
              )}
              {storageBadge === 'local' && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200">
                  {isAr
                    ? 'محفوظ على هذا الجهاز فقط'
                    : 'Saved on this device only'}
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB] leading-snug pt-1">
              {summary.title}
            </h2>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {onSave && storageBadge === 'unsaved' && (
            <button
              type="button"
              disabled={saving}
              onClick={onSave}
              className="min-h-[40px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <BookmarkPlus className="w-4 h-4" />
              )}
              <span>{isAr ? 'حفظ الملخص' : 'Save Summary'}</span>
            </button>
          )}

          {onGenerateQuiz && (
            <button
              type="button"
              onClick={onGenerateQuiz}
              className="min-h-[40px] px-4 rounded-xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>{isAr ? 'إنشاء اختبار من الملخص' : 'Generate Quiz'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F4F0FA] dark:bg-[#241B38] hover:bg-[#E8E0F6] dark:hover:bg-[#30244A] text-[#3D1F69] dark:text-[#E7DFF7] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F4F0FA] dark:bg-[#241B38] hover:bg-[#E8E0F6] dark:hover:bg-[#30244A] text-[#3D1F69] dark:text-[#E7DFF7] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>{isAr ? 'مشاركة' : 'Share'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F4F0FA] dark:bg-[#241B38] hover:bg-[#E8E0F6] dark:hover:bg-[#30244A] text-[#3D1F69] dark:text-[#E7DFF7] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4" />
            <span>{isAr ? 'طباعة' : 'Print'}</span>
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={handlePdf}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#4F2987]/35 dark:border-[#E4C981]/45 hover:bg-[#F6F1FC] dark:hover:bg-[#281E40] disabled:opacity-60 text-[#4F2987] dark:text-[#E4C981] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {exportingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4" />
            )}
            <span>
              {exportingPdf
                ? isAr
                  ? 'جارٍ التصدير...'
                  : 'Exporting...'
                : isAr
                ? 'تحميل PDF'
                : 'Download PDF'}
            </span>
          </button>
        </div>
      </div>

      {/* Section Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {filterChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setActiveFilter(chip.id)}
            className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeFilter === chip.id
                ? 'bg-[#4F2987] text-white'
                : 'bg-[#F6F3FB] dark:bg-[#221936] text-[#5C5172] dark:text-[#BCB2D0] hover:bg-[#ECE4F8] dark:hover:bg-[#2D2246]'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Content Sections */}
      <div className="space-y-6" dir={isContentAr ? 'rtl' : 'ltr'}>
        {show('overview') && summary.executive_summary && (
          <section className="space-y-2">
            <h3 className="text-sm font-extrabold text-[#4F2987] dark:text-[#E4C981]">
              {isContentAr ? 'نظرة عامة على المحاضرة' : 'General Overview'}
            </h3>
            <p className="text-sm leading-loose text-[#2C2240] dark:text-[#E2DAEF] whitespace-pre-line bg-[#FBF9FF] dark:bg-[#211834] p-4 rounded-2xl border border-[#ECE4F7] dark:border-[#2E2347]">
              {summary.executive_summary}
            </p>
          </section>
        )}

        {show('ideas') && summary.key_ideas.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[#4F2987] dark:text-[#E4C981]">
              {isContentAr ? 'النقاط الرئيسية المهمة' : 'Important Key Points'}
            </h3>
            <ul className="space-y-2 text-sm text-[#2C2240] dark:text-[#E2DAEF]">
              {summary.key_ideas.map((idea, i) => (
                <li
                  key={i}
                  className="p-3.5 rounded-2xl bg-[#F8F5FC] dark:bg-[#221936] leading-relaxed"
                >
                  <span className="font-extrabold text-[#5B3AC2] dark:text-[#E4C981] tabular-nums me-2">
                    {i + 1}.
                  </span>
                  {idea}
                </li>
              ))}
            </ul>
          </section>
        )}

        {show('sections') && summary.sections.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[#4F2987] dark:text-[#E4C981]">
              {isContentAr ? 'الأقسام والشروحات المنظمة' : 'Organized Sections & Explanations'}
            </h3>
            <div className="space-y-3">
              {summary.sections.map((sec, i) => (
                <div
                  key={i}
                  className="p-4 rounded-2xl bg-[#F8F5FC] dark:bg-[#221936] border border-[#EDE6F8] dark:border-[#2E2347] space-y-1.5"
                >
                  <h4 className="text-sm font-bold text-[#2E1750] dark:text-[#E4C981]">
                    {sec.heading}
                  </h4>
                  <p className="text-xs sm:text-sm text-[#4E4364] dark:text-[#CFC6E0] leading-relaxed whitespace-pre-line">
                    {sec.summary}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {show('concepts') && summary.difficult_concepts.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[#4F2987] dark:text-[#E4C981]">
              {isContentAr ? 'التعريفات والمفاهيم المهمة' : 'Important Definitions & Terminology'}
            </h3>
            <div className="space-y-2.5">
              {summary.difficult_concepts.map((c, i) => (
                <div
                  key={i}
                  className="p-4 rounded-2xl bg-[#FBF9FF] dark:bg-[#211834] border-s-4 border-[#7655D9] space-y-1"
                >
                  <h4 className="text-sm font-bold text-[#2E1750] dark:text-[#E4C981]">
                    {c.concept}
                  </h4>
                  <p className="text-xs sm:text-sm text-[#4E4364] dark:text-[#CFC6E0] leading-relaxed">
                    {c.explanation}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {show('glossary') && summary.glossary.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[#4F2987] dark:text-[#E4C981]">
              {isContentAr ? 'المسرد الأكاديمي للمصطلحات' : 'Academic Glossary'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {summary.glossary.map((item, i) => (
                <div
                  key={i}
                  className="p-4 rounded-2xl bg-[#F8F5FC] dark:bg-[#221936] space-y-1"
                >
                  <div className="text-sm font-bold text-[#4F2987] dark:text-[#E4C981]">
                    {item.term}
                  </div>
                  <p className="text-xs text-[#4E4364] dark:text-[#CFC6E0] leading-relaxed">
                    {item.definition}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {show('tips') && summary.study_tips.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[#4F2987] dark:text-[#E4C981]">
              {isContentAr ? 'نصائح للدراسة والمراجعة' : 'Study Tips'}
            </h3>
            <ul className="space-y-2 text-sm text-[#2C2240] dark:text-[#E2DAEF]">
              {summary.study_tips.map((tip, i) => (
                <li key={i} className="p-3.5 rounded-2xl bg-[#F8F5FC] dark:bg-[#221936]">
                  • {tip}
                </li>
              ))}
            </ul>
          </section>
        )}

        {show('practice') && summary.practice_questions.length > 0 && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[#4F2987] dark:text-[#E4C981]">
              {isContentAr ? 'أسئلة تدريبية للمراجعة' : 'Practice Questions'}
            </h3>
            <div className="space-y-2.5">
              {summary.practice_questions.map((pq, i) => (
                <details
                  key={i}
                  className="rounded-2xl bg-[#F8F5FC] dark:bg-[#221936] p-4"
                >
                  <summary className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] cursor-pointer">
                    {pq.question}
                  </summary>
                  <p className="text-xs sm:text-sm text-[#4E4364] dark:text-[#CFC6E0] mt-2 leading-relaxed pt-2 border-t border-[#E6DDF5] dark:border-[#34284E]">
                    {pq.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>
        )}
      </div>
    </article>
  );
}
