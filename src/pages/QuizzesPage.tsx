import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  fetchMyQuizAttempts,
  fetchMyQuizzes,
  fetchQuizQuestions,
  submitQuizAttemptSecure,
} from '../services/dataService';
import { toUserFriendlyError } from '../lib/errors';
import type { QuizAttemptRecord, QuizQuestionRecord, QuizRecord } from '../types';

export function QuizzesPage() {
  const { t, lang, navigate, selectedQuizId, setSelectedQuizId, showToast } = useApp();
  const { user, refreshProfile } = useAuth();
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeQuiz, setActiveQuiz] = useState<QuizRecord | null>(null);
  const [questions, setQuestions] = useState<QuizQuestionRecord[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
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
  } | null>(null);

  const startQuiz = async (quiz: QuizRecord) => {
    setActiveQuiz(quiz);
    setAnswers({});
    setResult(null);
    try {
      const qs = await fetchQuizQuestions(quiz.id);
      setQuestions(qs);
    } catch (err) {
      setQuestions([]);
      showToast(toUserFriendlyError(err, lang), 'error');
    }
  };

  useEffect(() => {
    if (!user) {
      setQuizzes([]);
      setAttempts([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    Promise.all([fetchMyQuizzes(user.id), fetchMyQuizAttempts(user.id)])
      .then(([qList, aList]) => {
        if (!active) return;
        setQuizzes(qList);
        setAttempts(aList);
        if (selectedQuizId) {
          const target = qList.find((q) => q.id === selectedQuizId);
          if (target) {
            void startQuiz(target);
          }
          setSelectedQuizId(null);
        }
      })
      .catch((err) => {
        if (active) showToast(toUserFriendlyError(err, lang), 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleSubmit = async () => {
    if (!activeQuiz || submitting) return;
    setSubmitting(true);
    try {
      const res = await submitQuizAttemptSecure(activeQuiz.id, answers);
      setResult(res);
      await refreshProfile();
      if (user) {
        const updatedAttempts = await fetchMyQuizAttempts(user.id);
        setAttempts(updatedAttempts);
      }
      if (res.points_awarded > 0) {
        showToast(
          lang === 'ar'
            ? `مبروك! حصلت على ${res.points_awarded} نقطة.`
            : `Congratulations! You earned ${res.points_awarded} points.`,
          'success'
        );
      }
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (activeQuiz) {
    return (
      <div className="space-y-6 animate-fade-up">
        <button
          type="button"
          onClick={() => {
            setActiveQuiz(null);
            setResult(null);
          }}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer min-h-[38px]"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t.quizzes.backToList}</span>
        </button>

        <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] space-y-2">
          <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
            {t.study.difficulties[activeQuiz.difficulty]} · {questions.length} {t.quizzes.questions}
          </div>
          <h1 className="text-xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {activeQuiz.title}
          </h1>
        </div>

        {result && (
          <div className="tp-hero-wallpaper rounded-3xl p-6 text-white flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-white/80">{t.quizzes.scoreLabel}</div>
              <div className="text-3xl font-extrabold tabular-nums">
                {result.score} / {result.total_questions}
              </div>
            </div>
            <div className="flex items-center gap-2.5 bg-white/10 rounded-2xl px-4 py-3 border border-white/15">
              <Award className="w-6 h-6 text-[#E4C981]" />
              <div>
                <div className="text-[11px] text-white/80">{t.quizzes.pointsAwarded}</div>
                <div className="text-xl font-extrabold tabular-nums text-[#E4C981]">
                  +{result.points_awarded}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="space-y-4">
          {questions.map((q, idx) => {
            const evalRow = result?.results.find((r) => r.question_id === q.id);
            return (
              <div
                key={q.id}
                className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3"
              >
                <div className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                  {idx + 1}. {q.question_text}
                </div>
                <div className="space-y-2">
                  {q.options.map((opt, optIdx) => {
                    const selected = answers[q.id] === optIdx;
                    const isCorrect = evalRow && evalRow.correct_option_index === optIdx;
                    const isWrongSelected = evalRow && selected && !evalRow.is_correct;

                    let style =
                      'bg-[#F8F6FB] dark:bg-[#120D1D] border-[#E0D8EE] dark:border-[#2F2447] text-[#2C2240] dark:text-[#E2DAEF]';
                    if (isCorrect) {
                      style =
                        'bg-[#EFF7F2] dark:bg-[#193024] border-[#388E5C] text-[#1A4D30] dark:text-[#B2E8C7]';
                    } else if (isWrongSelected) {
                      style =
                        'bg-[#FDF2F4] dark:bg-[#3A1922] border-[#C63B59] text-[#8C2038] dark:text-[#F8B4C4]';
                    } else if (selected) {
                      style =
                        'bg-[#EFE9F9] dark:bg-[#2C2047] border-[#4F2987] text-[#2E1750] dark:text-white';
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={Boolean(result)}
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                        className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-start text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${style}`}
                      >
                        <span>{opt}</span>
                        {isCorrect && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                        {isWrongSelected && <XCircle className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                {evalRow?.explanation && (
                  <p className="text-xs text-[#5C5172] dark:text-[#C5BCD9] pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040] leading-relaxed">
                    <span className="font-bold">{t.quizzes.explanation}: </span>
                    {evalRow.explanation}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {!result && questions.length > 0 && (
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="w-full min-h-[50px] rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-60 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? t.quizzes.submitting : t.quizzes.submitQuiz}</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.quizzes.title}
        </h1>
        <p className="text-sm text-[#5C5172] dark:text-[#B8AECB] mt-1">{t.quizzes.subtitle}</p>
      </div>

      {loading ? (
        <div className="h-44 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
      ) : quizzes.length === 0 ? (
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3">
          <ClipboardCheck className="w-10 h-10 text-[#4F2987]/50 dark:text-[#E4C981]/50 mx-auto" />
          <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.quizzes.emptyTitle}
          </h2>
          <p className="text-xs sm:text-sm text-[#5C5172] dark:text-[#B8AECB] max-w-md mx-auto">
            {t.quizzes.emptyDesc}
          </p>
          <button
            type="button"
            onClick={() => navigate('study')}
            className="min-h-[44px] px-6 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-semibold cursor-pointer"
          >
            {t.quizzes.goToStudy}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quizzes.map((q) => (
            <div
              key={q.id}
              className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                  {t.study.difficulties[q.difficulty]} · {q.question_count} {t.quizzes.questions}
                </div>
                <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">{q.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => startQuiz(q)}
                className="min-h-[42px] px-4 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                {t.quizzes.start}
              </button>
            </div>
          ))}
        </div>
      )}

      {attempts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
            {t.quizzes.historyTitle}
          </h2>
          <div className="bg-white dark:bg-[#191327] rounded-3xl border border-[#E7E2F1] dark:border-[#2C2244] divide-y divide-[#F0ECF7] dark:divide-[#2A2040]">
            {attempts.map((a) => (
              <div key={a.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                    {a.quiz?.title || t.quizzes.title}
                  </div>
                  <div className="text-xs text-[#6D6282] dark:text-[#ACA0C3]">
                    {new Date(a.completed_at).toLocaleDateString(lang === 'ar' ? 'ar-SY' : 'en-US')}
                  </div>
                </div>
                <div className="text-end shrink-0">
                  <div className="text-sm font-extrabold tabular-nums text-[#2E1750] dark:text-white">
                    {a.score} / {a.total_questions}
                  </div>
                  {a.points_awarded > 0 && (
                    <div className="text-xs font-semibold tabular-nums text-[#1F6A41] dark:text-[#8BE0B0]">
                      +{a.points_awarded} {t.home.pointsUnit}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
