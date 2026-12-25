import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Loader2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { GeneratedQuizQuestion, Language } from '../../types';
import { submitQuizAttemptSecure } from '../../services/dataService';

interface QuizPlayerProps {
  title: string;
  questions: GeneratedQuizQuestion[];
  language: Language;
  uiLang: Language;
  persistedQuizId?: string | null;
  persistedQuestionIds?: string[] | null;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function QuizPlayer({
  title,
  questions,
  language,
  uiLang,
  persistedQuizId = null,
  persistedQuestionIds = null,
  onNotify,
}: QuizPlayerProps) {
  const isAr = uiLang === 'ar';
  const isContentAr = language === 'ar';
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [pointsAwarded, setPointsAwarded] = useState<number | null>(null);
  const [serverResults, setServerResults] = useState<
    Array<{
      question_id: string;
      selected_index: number | null;
      correct_option_index: number;
      is_correct: boolean;
      explanation: string;
    }> | null
  >(null);

  const answeredCount = Object.keys(answers).length;
  const total = questions.length;
  const allAnswered = answeredCount === total && total > 0;

  const localScore = useMemo(() => {
    let correct = 0;
    questions.forEach((q, idx) => {
      if (answers[idx] === q.correct_option_index) correct += 1;
    });
    return correct;
  }, [answers, questions]);

  const finalScore = serverResults
    ? serverResults.filter((r) => r.is_correct).length
    : localScore;
  const percentage = total > 0 ? Math.round((finalScore / total) * 100) : 0;

  const handleSelect = (qIndex: number, optIndex: number) => {
    if (submitted) return;
    setAnswers((prev) => ({ ...prev, [qIndex]: optIndex }));
  };

  const handleSubmit = async () => {
    if (!allAnswered || submitted || submitting) return;

    // Only award rewards through the existing server-authoritative RPC when
    // the quiz actually exists in Supabase with verified question UUIDs.
    if (persistedQuizId && persistedQuestionIds && persistedQuestionIds.length === total) {
      setSubmitting(true);
      try {
        const answerPayload: Record<string, number> = {};
        persistedQuestionIds.forEach((qId, idx) => {
          answerPayload[qId] = answers[idx];
        });
        const res = await submitQuizAttemptSecure(persistedQuizId, answerPayload);
        setServerResults(res.results);
        setPointsAwarded(res.points_awarded);
        setSubmitted(true);
        if (res.points_awarded > 0) {
          onNotify(
            isAr
              ? `تم تصحيح الاختبار وإضافة ${res.points_awarded} نقطة إلى رصيدك!`
              : `Quiz graded! +${res.points_awarded} points added to your balance.`,
            'success'
          );
        }
        return;
      } catch {
        // Gracefully grade locally if RPC is unavailable, without claiming rewards
        onNotify(
          isAr
            ? 'تعذر تسجيل النتيجة في الخادم؛ تم التصحيح محلياً بدون احتساب نقاط.'
            : 'Could not reach the server; quiz was graded locally without awarding points.',
          'info'
        );
      } finally {
        setSubmitting(false);
      }
    }

    setSubmitted(true);
  };

  const handleRetry = () => {
    setAnswers({});
    setSubmitted(false);
    setServerResults(null);
    setPointsAwarded(null);
  };

  const optionLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const optionLettersAr = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

  return (
    <div className="bg-white dark:bg-[#191327] rounded-3xl p-5 sm:p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-5 animate-fade-up">
      {/* Header & Progress */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#EFEAF6] dark:border-[#2A2040]">
        <div>
          <h2 className="text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {title}
          </h2>
          <p className="text-xs text-[#6D6282] dark:text-[#ACA0C3] mt-0.5 tabular-nums">
            {isAr
              ? `تمت الإجابة على ${answeredCount} من ${total} سؤال`
              : `Answered ${answeredCount} of ${total} questions`}
          </p>
        </div>

        <div className="w-full sm:w-44 h-2 rounded-full bg-[#EFEAF6] dark:bg-[#291F42] overflow-hidden">
          <div
            className="h-full bg-gradient-to-l from-[#9A7FF0] to-[#5B3AC2] transition-all duration-300"
            style={{ width: `${total > 0 ? Math.round((answeredCount / total) * 100) : 0}%` }}
          />
        </div>
      </div>

      {/* Score Banner */}
      {submitted && (
        <div className="rounded-2xl p-5 bg-gradient-to-l from-[#2E1750] to-[#5B3AC2] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-[#E4C981]">
              {isAr ? 'النتيجة النهائية' : 'Final Score'}
            </div>
            <div className="text-3xl font-extrabold tabular-nums">
              {finalScore} / {total}{' '}
              <span className="text-lg font-bold text-[#E4C981]">({percentage}%)</span>
            </div>
            <p className="text-xs text-white/85">
              {percentage >= 85
                ? isAr
                  ? 'أداء ممتاز! أنت مستعد تماماً للامتحان.'
                  : 'Excellent work! You are well prepared.'
                : percentage >= 60
                ? isAr
                  ? 'أداء جيد! راجع الإجابات التي أخطأت بها لترسيخ المعلومات.'
                  : 'Good job! Review the missed questions below.'
                : isAr
                ? 'بداية موفقة — راجع الملخص وأعد المحاولة لتعزيز فهمك.'
                : 'Keep going! Review the summary and try again.'}
            </p>
            {pointsAwarded !== null && pointsAwarded > 0 && (
              <div className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full bg-[#E4C981]/20 text-[#F5E4BE] text-xs font-bold">
                <Award className="w-3.5 h-3.5" />
                <span>
                  {isAr ? `+${pointsAwarded} نقطة مكافأة` : `+${pointsAwarded} reward points`}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleRetry}
            className="min-h-[42px] px-5 rounded-xl bg-white text-[#2E1750] hover:bg-[#F5F0FE] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
          </button>
        </div>
      )}

      {/* Questions */}
      <div className="space-y-4" dir={isContentAr ? 'rtl' : 'ltr'}>
        {questions.map((q, qIdx) => {
          const selected = answers[qIdx];
          const verifiedResult = serverResults?.[qIdx];
          const correctIndex = verifiedResult?.correct_option_index ?? q.correct_option_index;
          const isQuestionCorrect = submitted && selected === correctIndex;
          const explanation = verifiedResult?.explanation ?? q.explanation;

          return (
            <div
              key={qIdx}
              className={`rounded-2xl p-4 sm:p-5 border transition-colors space-y-3 ${
                submitted
                  ? isQuestionCorrect
                    ? 'bg-emerald-50/45 dark:bg-emerald-950/15 border-emerald-200 dark:border-emerald-900/50'
                    : 'bg-rose-50/45 dark:bg-rose-950/15 border-rose-200 dark:border-rose-900/50'
                  : 'bg-[#F8F5FC] dark:bg-[#221936] border-[#ECE4F7] dark:border-[#2F234A]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#4F2987] text-white text-xs font-bold flex items-center justify-center shrink-0 tabular-nums mt-0.5">
                  {qIdx + 1}
                </span>
                <p className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] leading-relaxed flex-1">
                  {q.question_text}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup">
                {q.options.map((opt, optIdx) => {
                  const isChosen = selected === optIdx;
                  const isCorrectOpt = optIdx === correctIndex;

                  let styleClass =
                    'bg-white dark:bg-[#191327] border-[#E0D7F0] dark:border-[#34284E] text-[#2C2240] dark:text-[#E2DAEF] hover:border-[#7655D9]';

                  if (submitted) {
                    if (isCorrectOpt) {
                      styleClass =
                        'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-900 dark:text-emerald-200 font-semibold';
                    } else if (isChosen && !isCorrectOpt) {
                      styleClass =
                        'bg-rose-50 dark:bg-rose-950/40 border-rose-500 text-rose-900 dark:text-rose-200';
                    } else {
                      styleClass =
                        'bg-white/60 dark:bg-[#191327]/60 border-[#E5DDF4] dark:border-[#2D2246] text-[#6D6282] dark:text-[#9D92B2] opacity-75';
                    }
                  } else if (isChosen) {
                    styleClass =
                      'bg-[#EFE9F9] dark:bg-[#312352] border-[#5B3AC2] dark:border-[#E4C981] text-[#2E1750] dark:text-white font-semibold shadow-sm';
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      role="radio"
                      aria-checked={isChosen}
                      disabled={submitted}
                      onClick={() => handleSelect(qIdx, optIdx)}
                      className={`min-h-[46px] p-3 rounded-xl border text-start text-xs sm:text-sm flex items-start gap-2.5 transition-all cursor-pointer disabled:cursor-default ${styleClass}`}
                    >
                      <span className="w-6 h-6 rounded-md bg-[#EFEAF8] dark:bg-[#2B2044] text-[#4F2987] dark:text-[#E4C981] text-[11px] font-bold flex items-center justify-center shrink-0">
                        {isContentAr
                          ? optionLettersAr[optIdx] || optIdx + 1
                          : optionLetters[optIdx] || optIdx + 1}
                      </span>
                      <span className="flex-1 leading-snug pt-0.5">{opt}</span>
                      {submitted && isCorrectOpt && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      {submitted && isChosen && !isCorrectOpt && (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              {submitted && explanation && (
                <div className="pt-2.5 border-t border-[#E5DDF4] dark:border-[#34284E] text-xs leading-relaxed text-[#4E4364] dark:text-[#CFC6E0]">
                  <span className="font-bold text-[#4F2987] dark:text-[#E4C981] me-1">
                    {isContentAr ? 'التوضيح:' : 'Explanation:'}
                  </span>
                  {explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Submit Button */}
      {!submitted && (
        <button
          type="button"
          disabled={!allAnswered || submitting}
          onClick={handleSubmit}
          className="w-full min-h-[50px] rounded-xl bg-gradient-to-l from-[#7655D9] to-[#5B3AC2] hover:from-[#6747CB] hover:to-[#4C2DAC] disabled:opacity-55 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
        >
          {submitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>{isAr ? 'جارٍ التصحيح...' : 'Grading...'}</span>
            </>
          ) : (
            <span>
              {allAnswered
                ? isAr
                  ? 'تصحيح الاختبار وعرض النتيجة'
                  : 'Submit & View Score'
                : isAr
                ? `أجب عن جميع الأسئلة (${total - answeredCount} متبقية)`
                : `Answer all questions (${total - answeredCount} remaining)`}
            </span>
          )}
        </button>
      )}
    </div>
  );
}
