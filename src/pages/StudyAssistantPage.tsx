import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  BookOpen,
  ClipboardCheck,
  FileText,
  HardDrive,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Cloud,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { AiRobotIcon } from '../components/AiRobotIcon';
import { FileAttachmentField } from '../components/study/FileAttachmentField';
import { SummaryViewer } from '../components/study/SummaryViewer';
import { QuizPlayer } from '../components/study/QuizPlayer';
import {
  deleteLectureFromDB,
  fetchMyLectures,
  fetchQuizQuestions,
  generateQuizWithAI,
  saveQuizOnlyToDB,
  saveSummaryOnlyToDB,
  summarizeLectureWithAI,
} from '../services/dataService';
import {
  deleteLocalSummary,
  loadLocalSavedSummaries,
  saveLocalSummary,
  type SavedSummaryItem,
} from '../services/studyStorage';
import { formatSummaryAsPlainText, type ExportableSummary } from '../utils/summaryExport';
import type { ProcessedAttachment } from '../utils/fileProcessor';
import { toUserFriendlyError } from '../lib/errors';
import { isBackendConfigured } from '../lib/supabase';
import type {
  DifficultyLevel,
  GeneratedQuizQuestion,
  Language,
} from '../types';

type MainTab = 'summarize' | 'quiz' | 'saved';
type QuizSourceMode = 'summary' | 'text' | 'file';

export function StudyAssistantPage() {
  const { lang, universities, faculties, showToast, openGuestGate } = useApp();
  const { user, session, isAuthenticated, isVerifiedMember } = useAuth();
  const isAr = lang === 'ar';

  const [mainTab, setMainTab] = useState<MainTab>('summarize');

  // --- Tab 1: Summarize Lectures state ---
  const [title, setTitle] = useState('');
  const [sourceLang, setSourceLang] = useState<'ar' | 'en' | 'fr' | 'mixed'>('ar');
  const [outputLang, setOutputLang] = useState<Language>(lang);
  const [universityId, setUniversityId] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [inputMode, setInputMode] = useState<'text' | 'file'>('text');
  const [rawText, setRawText] = useState('');
  const [instructions, setInstructions] = useState('');
  const [attachment, setAttachment] = useState<ProcessedAttachment | null>(null);

  const [summarizing, setSummarizing] = useState(false);
  const [summaryStepLabel, setSummaryStepLabel] = useState('');
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [currentSummary, setCurrentSummary] = useState<ExportableSummary | null>(null);
  const [currentSummaryMeta, setCurrentSummaryMeta] = useState<{
    lectureId?: string;
    storageBadge: 'cloud' | 'local' | 'unsaved';
    sourceType: 'text' | 'pdf' | 'image' | 'camera';
  }>({ storageBadge: 'unsaved', sourceType: 'text' });
  const [savingSummary, setSavingSummary] = useState(false);

  // --- Tab 2: Generate Quizzes state ---
  const [quizSourceMode, setQuizSourceMode] = useState<QuizSourceMode>('text');
  const [quizTitle, setQuizTitle] = useState('');
  const [quizText, setQuizText] = useState('');
  const [quizAttachment, setQuizAttachment] = useState<ProcessedAttachment | null>(null);
  const [selectedSummaryIdForQuiz, setSelectedSummaryIdForQuiz] = useState('');
  const [quizDifficulty, setQuizDifficulty] = useState<DifficultyLevel>('medium');
  const [quizQuestionCount, setQuizQuestionCount] = useState(5);
  const [quizOptionsCount, setQuizOptionsCount] = useState<4 | 5 | 6>(4);
  const [quizOutputLang, setQuizOutputLang] = useState<Language>(lang);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<{
    title: string;
    language: Language;
    questions: GeneratedQuizQuestion[];
    persistedQuizId: string | null;
    persistedQuestionIds: string[] | null;
  } | null>(null);

  // --- Tab 3: Saved Summaries state ---
  const [savedItems, setSavedItems] = useState<SavedSummaryItem[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [openedSaved, setOpenedSaved] = useState<SavedSummaryItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const inFlightRef = useRef(false);

  useEffect(() => {
    setOutputLang(lang);
    setQuizOutputLang(lang);
  }, [lang]);

  const availableFaculties = useMemo(() => {
    if (!universityId) return [];
    return faculties.filter((f) => f.university_id === universityId);
  }, [universityId, faculties]);

  const loadSavedSummaries = useCallback(async () => {
    if (!user) return;
    setLoadingSaved(true);
    try {
      const localList = loadLocalSavedSummaries(user.id);
      if (isBackendConfigured) {
        const cloudLectures = await fetchMyLectures(user.id);
        const mappedCloud: SavedSummaryItem[] = cloudLectures
          .filter((l) => l.summaries && l.summaries.length > 0)
          .map((l) => {
            const s = l.summaries![0];
            return {
              id: s.id || l.id,
              lectureId: l.id,
              title: l.title,
              subject: l.custom_subject,
              language: l.language === 'en' ? 'en' : 'ar',
              sourceType:
                l.source_type === 'pdf' ||
                l.source_type === 'image' ||
                l.source_type === 'camera'
                  ? l.source_type
                  : 'text',
              createdAt: l.created_at,
              storageMode: 'cloud' as const,
              executive_summary: s.executive_summary || '',
              key_ideas: Array.isArray(s.key_ideas) ? s.key_ideas : [],
              sections: Array.isArray(s.sections) ? s.sections : [],
              difficult_concepts: Array.isArray(s.difficult_concepts)
                ? s.difficult_concepts
                : [],
              glossary: Array.isArray(s.glossary) ? s.glossary : [],
              study_tips: Array.isArray(s.study_tips) ? s.study_tips : [],
              practice_questions: Array.isArray(s.practice_questions)
                ? s.practice_questions
                : [],
            };
          });
        // Keep local-only entries that are not duplicated in cloud
        const cloudIds = new Set(mappedCloud.map((c) => c.lectureId));
        setSavedItems([...mappedCloud, ...localList.filter((l) => !cloudIds.has(l.lectureId))]);
      } else {
        setSavedItems(localList);
      }
    } catch {
      setSavedItems(loadLocalSavedSummaries(user.id));
    } finally {
      setLoadingSaved(false);
    }
  }, [user]);

  useEffect(() => {
    if (user && (mainTab === 'saved' || mainTab === 'quiz')) {
      loadSavedSummaries();
    }
  }, [user, mainTab, loadSavedSummaries]);

  const savedSubjects = useMemo(() => {
    const set = new Set<string>();
    savedItems.forEach((item) => {
      if (item.subject?.trim()) set.add(item.subject.trim());
    });
    return Array.from(set);
  }, [savedItems]);

  const filteredSaved = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return savedItems.filter((item) => {
      if (subjectFilter !== 'all' && (item.subject || '').trim() !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.subject || '').toLowerCase().includes(q) ||
        item.executive_summary.toLowerCase().includes(q)
      );
    });
  }, [savedItems, searchQuery, subjectFilter]);

  // Extra defense-in-depth guard if route is accessed directly without verified session
  if (!isAuthenticated || !isVerifiedMember || !user) {
    return (
      <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-4 max-w-md mx-auto my-8">
        <div className="w-20 h-20 rounded-full mx-auto p-[3px] bg-[linear-gradient(145deg,#9A7FF0_0%,#7655D9_50%,#5B3AC2_100%)] flex items-center justify-center shadow-lg">
          <AiRobotIcon size={54} />
        </div>
        <h1 className="text-xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {isAr ? 'مساعد الدراسة الذكي' : 'AI Study Assistant'}
        </h1>
        <p className="text-sm text-[#5C5172] dark:text-[#B8AECB] leading-relaxed">
          {isAr
            ? 'سجّل الدخول بحساب مفعّل للاستفادة من تلخيص المحاضرات، إنشاء الاختبارات، وحفظ ملخصاتك الدراسية.'
            : 'Sign in with a verified account to summarize lectures, generate quizzes, and save your study notes.'}
        </p>
        <button
          type="button"
          onClick={openGuestGate}
          className="min-h-[46px] px-6 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-sm font-bold cursor-pointer transition-colors"
        >
          {isAr ? 'تسجيل الدخول أو إنشاء حساب' : 'Sign in or Register'}
        </button>
      </div>
    );
  }

  const handleSummarize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current) return;
    setSummaryError(null);

    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      const msg = isAr ? 'يرجى إدخال عنوان المحاضرة.' : 'Please enter a lecture title.';
      setSummaryError(msg);
      showToast(msg, 'error');
      return;
    }

    const isTextAttachment = inputMode === 'file' && attachment?.sourceType === 'text';
    const effectiveRawText =
      inputMode === 'text'
        ? rawText.trim()
        : isTextAttachment
          ? (attachment?.extractedText || '').trim()
          : '';
    const hasBinaryFile = Boolean(inputMode === 'file' && attachment && !isTextAttachment && attachment.base64);

    if (inputMode === 'text' && effectiveRawText.length < 20) {
      const msg = isAr
        ? 'يرجى لصق نص المحاضرة (20 حرفاً على الأقل).'
        : 'Please enter at least 20 characters of lecture text.';
      setSummaryError(msg);
      showToast(msg, 'error');
      return;
    }

    if (inputMode === 'text' && effectiveRawText.length > 150_000) {
      const msg = isAr
        ? 'نص المحاضرة طويل جداً. الحد الأقصى هو 150,000 حرف، يرجى تقسيم المحاضرة إلى جزأين.'
        : 'Lecture text is too long. Maximum is 150,000 characters; please split into two parts.';
      setSummaryError(msg);
      showToast(msg, 'error');
      return;
    }

    if (inputMode === 'file' && !attachment) {
      const msg = isAr
        ? 'يرجى رفع ملف PDF أو ملف نصي أو صورة أو التقاط صورة للمحاضرة.'
        : 'Please upload a PDF, text document, or image, or capture a photo.';
      setSummaryError(msg);
      showToast(msg, 'error');
      return;
    }

    if (!session?.access_token) {
      const msg = isAr
        ? 'يرجى تسجيل الدخول للوصول إلى التلخيص الذكي.'
        : 'Please sign in to use AI summarization.';
      setSummaryError(msg);
      showToast(msg, 'error');
      return;
    }

    const uniName = universities.find((u) => u.id === universityId)?.name_ar;
    const facName = faculties.find((f) => f.id === facultyId)?.name_ar;
    const isLongLecture = !hasBinaryFile && effectiveRawText.length > 24_000;

    inFlightRef.current = true;
    setSummarizing(true);
    setCurrentSummary(null);
    setSummaryStepLabel(
      hasBinaryFile
        ? isAr
          ? 'جارٍ قراءة المحتوى المرفق وتحليله...'
          : 'Reading and analyzing attachment...'
        : isLongLecture
          ? isAr
            ? 'محاضرة طويلة — جارٍ تحليل الأجزاء وتجميع الملخص...'
            : 'Long lecture — analyzing parts and synthesizing summary...'
          : isAr
            ? 'جارٍ تحليل المحاضرة وتنظيم الملخص...'
            : 'Analyzing lecture and structuring summary...'
    );

    try {
      const result = await summarizeLectureWithAI({
        accessToken: session.access_token,
        title: cleanTitle,
        language: sourceLang,
        rawText: effectiveRawText,
        instructions: instructions.trim() || undefined,
        fileDataBase64: hasBinaryFile ? attachment?.base64 : undefined,
        fileMimeType: hasBinaryFile ? attachment?.mimeType : undefined,
        universityName: uniName,
        facultyName: facName,
        subjectName: subjectName.trim() || undefined,
        outputLanguage: outputLang,
      });

      const exportable: ExportableSummary = {
        title: result.lecture_title?.trim() || cleanTitle,
        subject: result.subject_info?.trim() || subjectName.trim() || null,
        language: outputLang,
        createdAt: new Date().toISOString(),
        executive_summary: result.executive_summary || '',
        key_ideas: Array.isArray(result.key_ideas) ? result.key_ideas : [],
        sections: Array.isArray(result.sections) ? result.sections : [],
        difficult_concepts: Array.isArray(result.difficult_concepts)
          ? result.difficult_concepts
          : [],
        glossary: Array.isArray(result.glossary) ? result.glossary : [],
        study_tips: Array.isArray(result.study_tips) ? result.study_tips : [],
        practice_questions: Array.isArray(result.practice_questions)
          ? result.practice_questions
          : [],
      };

      setCurrentSummary(exportable);
      setCurrentSummaryMeta({
        storageBadge: 'unsaved',
        sourceType:
          inputMode === 'text' || isTextAttachment
            ? 'text'
            : attachment?.sourceType === 'pdf' ||
                attachment?.sourceType === 'image' ||
                attachment?.sourceType === 'camera'
              ? attachment.sourceType
              : 'image',
      });
      setSummaryError(null);
      showToast(
        result._meta?.wasChunked
          ? isAr
            ? `تم إنشاء الملخص بنجاح عبر تحليل ${result._meta.chunksProcessed} أجزاء من المحاضرة.`
            : `Lecture summarized successfully across ${result._meta.chunksProcessed} parts.`
          : isAr
            ? 'تم إنشاء ملخص المحاضرة بنجاح.'
            : 'Lecture summary generated successfully.',
        'success'
      );
    } catch (err) {
      const friendly = toUserFriendlyError(err, lang);
      setSummaryError(friendly);
      showToast(friendly, 'error');
    } finally {
      inFlightRef.current = false;
      setSummarizing(false);
      setSummaryStepLabel('');
    }
  };

  const handleSaveCurrentSummary = async () => {
    if (!currentSummary || savingSummary) return;
    setSavingSummary(true);
    try {
      if (isBackendConfigured) {
        const saved = await saveSummaryOnlyToDB({
          userId: user.id,
          title: currentSummary.title,
          language: sourceLang,
          sourceType: currentSummaryMeta.sourceType,
          rawText: inputMode === 'text' ? rawText : `[${attachment?.fileName || 'file'}]`,
          universityId: universityId || null,
          facultyId: facultyId || null,
          customSubject: currentSummary.subject || subjectName.trim() || null,
          summary: {
            executive_summary: currentSummary.executive_summary,
            key_ideas: currentSummary.key_ideas,
            sections: currentSummary.sections,
            difficult_concepts: currentSummary.difficult_concepts,
            glossary: currentSummary.glossary,
            study_tips: currentSummary.study_tips,
            practice_questions: currentSummary.practice_questions,
          },
        });
        setCurrentSummaryMeta((prev) => ({
          ...prev,
          lectureId: saved.lectureId,
          storageBadge: 'cloud',
        }));
        showToast(
          isAr ? 'تم حفظ الملخص في حسابك.' : 'Summary saved to your account.',
          'success'
        );
        loadSavedSummaries();
        return;
      }
      throw new Error('LOCAL_FALLBACK');
    } catch {
      const localId = `local-${Date.now()}`;
      saveLocalSummary(user.id, {
        id: localId,
        lectureId: localId,
        title: currentSummary.title,
        subject: currentSummary.subject || null,
        language: currentSummary.language,
        sourceType: currentSummaryMeta.sourceType,
        createdAt: currentSummary.createdAt || new Date().toISOString(),
        executive_summary: currentSummary.executive_summary,
        key_ideas: currentSummary.key_ideas,
        sections: currentSummary.sections,
        difficult_concepts: currentSummary.difficult_concepts,
        glossary: currentSummary.glossary,
        study_tips: currentSummary.study_tips,
        practice_questions: currentSummary.practice_questions,
      });
      setCurrentSummaryMeta((prev) => ({
        ...prev,
        lectureId: localId,
        storageBadge: 'local',
      }));
      showToast(
        isAr
          ? 'تم الحفظ محلياً على هذا الجهاز فقط (المزامنة غير متاحة حالياً).'
          : 'Saved locally on this device only (cloud sync unavailable).',
        'info'
      );
      loadSavedSummaries();
    } finally {
      setSavingSummary(false);
    }
  };

  const handleJumpToQuizFromSummary = (summary: ExportableSummary, summaryId?: string) => {
    setQuizSourceMode('summary');
    setQuizTitle(summary.title);
    setQuizText(formatSummaryAsPlainText(summary));
    setQuizOutputLang(summary.language);
    if (summaryId) setSelectedSummaryIdForQuiz(summaryId);
    setActiveQuiz(null);
    setMainTab('quiz');
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current) return;

    let cleanTitle = quizTitle.trim();
    let summaryPayload = '';
    let rawPayload = '';

    if (quizSourceMode === 'summary') {
      const chosen = savedItems.find((s) => s.id === selectedSummaryIdForQuiz);
      if (chosen) {
        summaryPayload = formatSummaryAsPlainText({
          title: chosen.title,
          subject: chosen.subject,
          language: chosen.language,
          executive_summary: chosen.executive_summary,
          key_ideas: chosen.key_ideas,
          sections: chosen.sections,
          difficult_concepts: chosen.difficult_concepts,
          glossary: chosen.glossary,
          study_tips: chosen.study_tips,
          practice_questions: chosen.practice_questions,
        });
        if (!cleanTitle) cleanTitle = chosen.title;
      } else if (quizText.trim().length >= 20) {
        summaryPayload = quizText.trim();
      }
      if (summaryPayload.length < 20) {
        showToast(
          isAr
            ? 'يرجى اختيار ملخص محفوظ أو التبديل إلى إدخال نص أو ملف.'
            : 'Please select a saved summary or switch to text/file input.',
          'error'
        );
        return;
      }
    } else if (quizSourceMode === 'text') {
      if (quizText.trim().length < 20) {
        showToast(
          isAr
            ? 'يرجى إدخال نص المحاضرة (20 حرفاً على الأقل).'
            : 'Please enter at least 20 characters of lecture text.',
          'error'
        );
        return;
      }
      rawPayload = quizText.trim();
    } else if (!quizAttachment) {
      showToast(
        isAr ? 'يرجى إرفاق ملف PDF أو ملف نصي أو صورة للمحاضرة.' : 'Please attach a PDF, text document, or image.',
        'error'
      );
      return;
    } else if (quizAttachment.sourceType === 'text' && quizAttachment.extractedText) {
      rawPayload = quizAttachment.extractedText;
    }

    if (cleanTitle.length < 2) {
      cleanTitle = isAr ? 'اختبار تدريبي من المحاضرة' : 'Lecture Practice Quiz';
    }

    if (!session?.access_token) {
      showToast(
        isAr ? 'يرجى تسجيل الدخول لإنشاء الاختبارات.' : 'Please sign in to generate quizzes.',
        'error'
      );
      return;
    }

    inFlightRef.current = true;
    setGeneratingQuiz(true);
    setActiveQuiz(null);

    try {
      const hasQuizBinaryFile =
        quizSourceMode === 'file' &&
        Boolean(quizAttachment && quizAttachment.sourceType !== 'text' && quizAttachment.base64);
      const questions = await generateQuizWithAI({
        accessToken: session.access_token,
        title: cleanTitle,
        language: quizOutputLang,
        rawText: rawPayload,
        summaryText: summaryPayload,
        fileDataBase64: hasQuizBinaryFile ? quizAttachment?.base64 : undefined,
        fileMimeType: hasQuizBinaryFile ? quizAttachment?.mimeType : undefined,
        difficulty: quizDifficulty,
        quizQuestionCount,
        optionsCount: quizOptionsCount,
        outputLanguage: quizOutputLang,
      });

      if (questions.length === 0) {
        throw new Error(
          isAr
            ? 'لم يتمكن الذكاء الاصطناعي من استخراج أسئلة كافية من هذا المحتوى.'
            : 'Could not generate enough questions from the supplied material.'
        );
      }

      let persistedQuizId: string | null = null;
      let persistedQuestionIds: string[] | null = null;

      if (isBackendConfigured) {
        try {
          const linkedLecture =
            quizSourceMode === 'summary'
              ? savedItems.find((s) => s.id === selectedSummaryIdForQuiz)?.lectureId || null
              : null;
          const saved = await saveQuizOnlyToDB({
            userId: user.id,
            lectureId: linkedLecture,
            title: cleanTitle,
            difficulty: quizDifficulty,
            questions,
          });
          const qRows = await fetchQuizQuestions(saved.quizId);
          persistedQuizId = saved.quizId;
          persistedQuestionIds = qRows.map((q) => q.id);
        } catch {
          // Proceed with interactive local grading if persistence fails
        }
      }

      setActiveQuiz({
        title: cleanTitle,
        language: quizOutputLang,
        questions,
        persistedQuizId,
        persistedQuestionIds,
      });
      showToast(
        isAr ? 'الاختبار جاهز! ابدأ الإجابة الآن.' : 'Your quiz is ready! Start answering below.',
        'success'
      );
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      inFlightRef.current = false;
      setGeneratingQuiz(false);
    }
  };

  const handleDeleteSaved = async (item: SavedSummaryItem) => {
    setDeletingId(item.id);
    try {
      if (item.storageMode === 'cloud' && isBackendConfigured) {
        await deleteLectureFromDB(user.id, item.lectureId);
      } else {
        deleteLocalSummary(user.id, item.id);
      }
      setSavedItems((prev) => prev.filter((x) => x.id !== item.id));
      if (openedSaved?.id === item.id) setOpenedSaved(null);
      setConfirmDeleteId(null);
      showToast(isAr ? 'تم حذف الملخص بنجاح.' : 'Summary deleted.', 'success');
    } catch (err) {
      showToast(toUserFriendlyError(err, lang), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const tabs: Array<{ id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'summarize', label: isAr ? 'تلخيص المحاضرات' : 'Summarize Lectures', icon: Sparkles },
    { id: 'quiz', label: isAr ? 'إنشاء اختبارات' : 'Generate Quizzes', icon: ClipboardCheck },
    { id: 'saved', label: isAr ? 'الملخصات المحفوظة' : 'Saved Summaries', icon: BookmarkCheck },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Assistant Header Banner with Animated Robot Mascot */}
      <section className="tp-hero-wallpaper rounded-3xl p-5 sm:p-6 text-white flex items-center gap-4 shadow-md">
        <div className="w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full p-[2.5px] bg-[conic-gradient(from_320deg,#F5E4BE_0deg,#EFEAF8_120deg,#BFA4E4_240deg,#F5E4BE_360deg)] shrink-0 shadow-[0_8px_22px_rgba(0,0,0,0.28)]">
          <div className="w-full h-full rounded-full bg-[linear-gradient(145deg,#9A7FF0_0%,#7655D9_50%,#5B3AC2_100%)] flex items-center justify-center">
            <AiRobotIcon size={46} />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl sm:text-2xl font-extrabold text-white leading-tight">
            {isAr ? 'مساعد الدراسة الذكي' : 'AI Study Assistant'}
          </h1>
          <p className="text-xs sm:text-sm text-white/85 mt-1 leading-relaxed">
            {isAr
              ? 'لخّص محاضراتك من النص أو PDF أو الصور، وأنشئ اختبارات تفاعلية دقيقة، واحفظ ملخصاتك للمراجعة.'
              : 'Summarize lectures from text, PDFs, or images, build interactive quizzes, and organize saved notes.'}
          </p>
        </div>
      </section>

      {/* Main 3 Tabs */}
      <div
        role="tablist"
        aria-label={isAr ? 'أقسام مساعد الدراسة الذكي' : 'AI Study Assistant sections'}
        className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm"
      >
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = mainTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMainTab(id)}
              className={`min-h-[46px] px-2 sm:px-4 rounded-xl text-[11px] sm:text-xs font-bold flex flex-col sm:flex-row items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-l from-[#7655D9] to-[#5B3AC2] text-white shadow-sm'
                  : 'text-[#5C5172] dark:text-[#BCB2D0] hover:bg-[#F5F1FC] dark:hover:bg-[#231A38]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SUMMARIZE LECTURES */}
      {mainTab === 'summarize' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSummarize}
            className="bg-white dark:bg-[#191327] rounded-3xl p-5 sm:p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-5"
          >
            <div>
              <label className="block text-xs font-bold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {isAr ? 'عنوان المحاضرة *' : 'Lecture Title *'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: مقدمة في تشريح الجهاز العصبي — المحاضرة 3'
                    : 'e.g., Introduction to Neuroanatomy — Lecture 3'
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#7655D9]/45"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'لغة المحاضرة الأصلية' : 'Source Language'}
                </label>
                <select
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value as 'ar' | 'en' | 'fr' | 'mixed')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                >
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                  <option value="fr">Français</option>
                  <option value="mixed">{isAr ? 'مختلط' : 'Mixed'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'لغة الملخص الناتج' : 'Output Language'}
                </label>
                <select
                  value={outputLang}
                  onChange={(e) => setOutputLang(e.target.value as Language)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                >
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'اسم المادة (اختياري)' : 'Subject (optional)'}
                </label>
                <input
                  type="text"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder={isAr ? 'مثال: فيزياء عامة، قانون مدني' : 'e.g., Physics, Civil Law'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={universityId}
                onChange={(e) => {
                  setUniversityId(e.target.value);
                  setFacultyId('');
                }}
                aria-label={isAr ? 'الجامعة' : 'University'}
                className="min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
              >
                <option value="">{isAr ? 'اختر الجامعة (اختياري)' : 'Select University (optional)'}</option>
                {universities.map((u) => (
                  <option key={u.id} value={u.id}>
                    {isAr ? u.name_ar : u.name_en}
                  </option>
                ))}
              </select>

              <select
                value={facultyId}
                onChange={(e) => setFacultyId(e.target.value)}
                disabled={availableFaculties.length === 0}
                aria-label={isAr ? 'الكلية' : 'Faculty'}
                className="min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm disabled:opacity-55"
              >
                <option value="">{isAr ? 'اختر الكلية (اختياري)' : 'Select Faculty (optional)'}</option>
                {availableFaculties.map((f) => (
                  <option key={f.id} value={f.id}>
                    {isAr ? f.name_ar : f.name_en}
                  </option>
                ))}
              </select>
            </div>

            {/* Input Source Switch */}
            <div className="space-y-3">
              <div className="inline-flex p-1 rounded-xl bg-[#F4F0FA] dark:bg-[#120D1D] border border-[#E4DCF2] dark:border-[#2C2244]">
                <button
                  type="button"
                  disabled={summarizing}
                  onClick={() => {
                    setInputMode('text');
                    setSummaryError(null);
                  }}
                  className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                    inputMode === 'text'
                      ? 'bg-white dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] shadow-sm'
                      : 'text-[#5C5172] dark:text-[#BCB2D0]'
                  }`}
                >
                  {isAr ? 'إدخال نص مباشر' : 'Direct Text'}
                </button>
                <button
                  type="button"
                  disabled={summarizing}
                  onClick={() => {
                    setInputMode('file');
                    setSummaryError(null);
                  }}
                  className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                    inputMode === 'file'
                      ? 'bg-white dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] shadow-sm'
                      : 'text-[#5C5172] dark:text-[#BCB2D0]'
                  }`}
                >
                  {isAr ? 'PDF / نص / صورة / كاميرا' : 'PDF / Text / Image / Camera'}
                </button>
              </div>

              {inputMode === 'text' ? (
                <div className="space-y-1.5">
                  <textarea
                    rows={7}
                    value={rawText}
                    disabled={summarizing}
                    onChange={(e) => {
                      setRawText(e.target.value);
                      if (summaryError) setSummaryError(null);
                    }}
                    placeholder={
                      isAr
                        ? 'الصق نص المحاضرة أو الملاحظات هنا (20 حرفاً على الأقل)...'
                        : 'Paste your lecture text or notes here (at least 20 characters)...'
                    }
                    className="w-full p-4 rounded-2xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#7655D9]/45 resize-y disabled:opacity-60"
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#7A6F8E] dark:text-[#9D92B2]">
                    <span>
                      {rawText.length > 24_000
                        ? isAr
                          ? 'محاضرة طويلة — سيتم تحليلها على عدة أجزاء تلقائياً للحفاظ على كل التفاصيل.'
                          : 'Long lecture — will be analyzed in multiple parts automatically.'
                        : ''}
                    </span>
                    <span className={`tabular-nums shrink-0 ${rawText.length > 150_000 ? 'text-rose-600 font-bold' : ''}`}>
                      {rawText.length.toLocaleString()} / 150,000
                    </span>
                  </div>
                </div>
              ) : (
                <FileAttachmentField
                  lang={lang}
                  attachment={attachment}
                  onAttachmentChange={(next) => {
                    setAttachment(next);
                    if (summaryError) setSummaryError(null);
                  }}
                  onError={(msg) => {
                    setSummaryError(msg);
                    showToast(msg, 'error');
                  }}
                />
              )}

              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'تعليمات إضافية للمساعد (اختياري)' : 'Additional Focus Instructions (optional)'}
                </label>
                <input
                  type="text"
                  maxLength={2000}
                  disabled={summarizing}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: ركّز على التعريفات والقوانين وأسئلة الامتحان المتوقعة'
                      : 'e.g., Focus on definitions, formulas, and exam concepts'
                  }
                  className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#7655D9]/45 disabled:opacity-60"
                />
              </div>
            </div>

            {summaryError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl p-3.5 bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F0CCD5] dark:border-[#5D2735] text-xs sm:text-sm font-semibold text-[#9E2242] dark:text-[#F5A8BA]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed flex-1">{summaryError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={summarizing}
              className="w-full min-h-[50px] rounded-xl bg-gradient-to-l from-[#7655D9] to-[#5B3AC2] hover:from-[#6747CB] hover:to-[#4C2DAC] disabled:opacity-65 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
            >
              {summarizing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{summaryStepLabel || (isAr ? 'جارٍ التلخيص...' : 'Summarizing...')}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-[#E4C981]" />
                  <span>{isAr ? 'لخص المحاضرة' : 'Summarize Lecture'}</span>
                </>
              )}
            </button>
          </form>

          {summarizing && (
            <div className="bg-white dark:bg-[#191327] rounded-3xl p-8 border border-[#E7E2F1] dark:border-[#2C2244] flex flex-col items-center text-center gap-3 animate-fade-up">
              <div className="w-16 h-16 rounded-full bg-[linear-gradient(145deg,#9A7FF0_0%,#7655D9_50%,#5B3AC2_100%)] flex items-center justify-center shadow-lg">
                <AiRobotIcon size={46} />
              </div>
              <p className="text-sm font-bold text-[#2E1750] dark:text-[#F4EFFB]">
                {isAr ? 'يعمل المساعد الذكي على قراءة المحاضرة وتنظيمها...' : 'Analyzing your lecture material...'}
              </p>
              <div className="w-48 h-1.5 rounded-full bg-[#EFEAF6] dark:bg-[#291F42] overflow-hidden">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-l from-[#9A7FF0] to-[#5B3AC2] animate-pulse" />
              </div>
            </div>
          )}

          {currentSummary && !summarizing && (
            <SummaryViewer
              summary={currentSummary}
              uiLang={lang}
              storageBadge={currentSummaryMeta.storageBadge}
              saving={savingSummary}
              onSave={handleSaveCurrentSummary}
              onGenerateQuiz={() =>
                handleJumpToQuizFromSummary(currentSummary, currentSummaryMeta.lectureId)
              }
              onNotify={showToast}
            />
          )}
        </div>
      )}

      {/* TAB 2: GENERATE QUIZZES */}
      {mainTab === 'quiz' && (
        <div className="space-y-6">
          <form
            onSubmit={handleGenerateQuiz}
            className="bg-white dark:bg-[#191327] rounded-3xl p-5 sm:p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-5"
          >
            <div>
              <label className="block text-xs font-bold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                {isAr ? 'عنوان الاختبار' : 'Quiz Title'}
              </label>
              <input
                type="text"
                value={quizTitle}
                onChange={(e) => setQuizTitle(e.target.value)}
                placeholder={
                  isAr ? 'مثال: اختبار مراجعة الفصل الأول' : 'e.g., Chapter 1 Review Quiz'
                }
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm focus:outline-none focus:ring-2 focus:ring-[#7655D9]/45"
              />
            </div>

            {/* Source Selector */}
            <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#F4F0FA] dark:bg-[#120D1D] border border-[#E4DCF2] dark:border-[#2C2244] gap-1">
              {(
                [
                  { id: 'summary', label: isAr ? 'من ملخص' : 'From Summary' },
                  { id: 'text', label: isAr ? 'من نص جديد' : 'From Text' },
                  { id: 'file', label: isAr ? 'PDF / صورة' : 'PDF / Image' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setQuizSourceMode(opt.id)}
                  className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    quizSourceMode === opt.id
                      ? 'bg-white dark:bg-[#271D3D] text-[#4F2987] dark:text-[#E4C981] shadow-sm'
                      : 'text-[#5C5172] dark:text-[#BCB2D0]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {quizSourceMode === 'summary' && (
              <div className="space-y-3">
                {savedItems.length > 0 && (
                  <select
                    value={selectedSummaryIdForQuiz}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedSummaryIdForQuiz(id);
                      const found = savedItems.find((s) => s.id === id);
                      if (found) {
                        setQuizTitle(found.title);
                        setQuizOutputLang(found.language);
                      }
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                  >
                    <option value="">
                      {isAr ? 'اختر من ملخصاتك المحفوظة...' : 'Select a saved summary...'}
                    </option>
                    {savedItems.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                )}

                {!selectedSummaryIdForQuiz && (
                  <textarea
                    rows={5}
                    value={quizText}
                    onChange={(e) => setQuizText(e.target.value)}
                    placeholder={
                      isAr
                        ? 'أو الصق ملخص المحاضرة هنا لإنشاء الأسئلة منه...'
                        : 'Or paste a lecture summary here to generate questions from...'
                    }
                    className="w-full p-4 rounded-2xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm leading-relaxed"
                  />
                )}
              </div>
            )}

            {quizSourceMode === 'text' && (
              <textarea
                rows={6}
                value={quizText}
                onChange={(e) => setQuizText(e.target.value)}
                placeholder={
                  isAr
                    ? 'الصق نص المحاضرة لإنشاء أسئلة متعددة الخيارات دقيقة...'
                    : 'Paste lecture text to generate accurate multiple-choice questions...'
                }
                className="w-full p-4 rounded-2xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm leading-relaxed"
              />
            )}

            {quizSourceMode === 'file' && (
              <FileAttachmentField
                lang={lang}
                attachment={quizAttachment}
                onAttachmentChange={setQuizAttachment}
                onError={(msg) => showToast(msg, 'error')}
              />
            )}

            {/* Quiz Options Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'مستوى الصعوبة' : 'Difficulty'}
                </label>
                <select
                  value={quizDifficulty}
                  onChange={(e) => setQuizDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                >
                  <option value="easy">{isAr ? 'سهل' : 'Easy'}</option>
                  <option value="medium">{isAr ? 'متوسط' : 'Medium'}</option>
                  <option value="hard">{isAr ? 'صعب' : 'Hard'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'عدد الأسئلة' : 'Questions'}
                </label>
                <select
                  value={quizQuestionCount}
                  onChange={(e) => setQuizQuestionCount(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm tabular-nums"
                >
                  {[3, 5, 7, 10, 12, 15].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'خيارات لكل سؤال' : 'Options / Question'}
                </label>
                <select
                  value={quizOptionsCount}
                  onChange={(e) => setQuizOptionsCount(Number(e.target.value) as 4 | 5 | 6)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm tabular-nums"
                >
                  <option value={4}>4</option>
                  <option value={5}>5</option>
                  <option value={6}>6</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3C3252] dark:text-[#D5CCE6] mb-1.5">
                  {isAr ? 'لغة الاختبار' : 'Quiz Language'}
                </label>
                <select
                  value={quizOutputLang}
                  onChange={(e) => setQuizOutputLang(e.target.value as Language)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F6FB] dark:bg-[#120D1D] border border-[#DDD5EC] dark:border-[#32264B] text-sm"
                >
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={generatingQuiz}
              className="w-full min-h-[50px] rounded-xl bg-gradient-to-l from-[#7655D9] to-[#5B3AC2] hover:from-[#6747CB] hover:to-[#4C2DAC] disabled:opacity-65 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              {generatingQuiz ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{isAr ? 'جارٍ إعداد الاختبار التفاعلي...' : 'Building interactive quiz...'}</span>
                </>
              ) : (
                <>
                  <ClipboardCheck className="w-4 h-4 text-[#E4C981]" />
                  <span>{isAr ? 'إنشاء اختبار تفاعلي' : 'Generate Interactive Quiz'}</span>
                </>
              )}
            </button>
          </form>

          {activeQuiz && (
            <QuizPlayer
              title={activeQuiz.title}
              questions={activeQuiz.questions}
              language={activeQuiz.language}
              uiLang={lang}
              persistedQuizId={activeQuiz.persistedQuizId}
              persistedQuestionIds={activeQuiz.persistedQuestionIds}
              onNotify={showToast}
            />
          )}
        </div>
      )}

      {/* TAB 3: SAVED SUMMARIES */}
      {mainTab === 'saved' && (
        <div className="space-y-5">
          {openedSaved ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setOpenedSaved(null)}
                className="min-h-[40px] px-4 rounded-xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] text-xs font-bold text-[#4F2987] dark:text-[#E4C981] cursor-pointer"
              >
                {isAr ? '→ العودة إلى الملخصات المحفوظة' : '← Back to Saved Summaries'}
              </button>

              <SummaryViewer
                summary={{
                  title: openedSaved.title,
                  subject: openedSaved.subject,
                  language: openedSaved.language,
                  createdAt: openedSaved.createdAt,
                  executive_summary: openedSaved.executive_summary,
                  key_ideas: openedSaved.key_ideas,
                  sections: openedSaved.sections,
                  difficult_concepts: openedSaved.difficult_concepts,
                  glossary: openedSaved.glossary,
                  study_tips: openedSaved.study_tips,
                  practice_questions: openedSaved.practice_questions,
                }}
                uiLang={lang}
                storageBadge={openedSaved.storageMode}
                onGenerateQuiz={() =>
                  handleJumpToQuizFromSummary(
                    {
                      title: openedSaved.title,
                      subject: openedSaved.subject,
                      language: openedSaved.language,
                      createdAt: openedSaved.createdAt,
                      executive_summary: openedSaved.executive_summary,
                      key_ideas: openedSaved.key_ideas,
                      sections: openedSaved.sections,
                      difficult_concepts: openedSaved.difficult_concepts,
                      glossary: openedSaved.glossary,
                      study_tips: openedSaved.study_tips,
                      practice_questions: openedSaved.practice_questions,
                    },
                    openedSaved.id
                  )
                }
                onNotify={showToast}
              />
            </div>
          ) : (
            <>
              {/* Storage Notice when Local Only */}
              {!isBackendConfigured && (
                <div className="rounded-2xl p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2.5">
                  <HardDrive className="w-4 h-4 shrink-0" />
                  <span>
                    {isAr
                      ? 'تُحفظ الملخصات حالياً على هذا الجهاز فقط ولا تتم مزامنتها عبر الأجهزة.'
                      : 'Summaries are currently saved on this device only and are not synced across devices.'}
                  </span>
                </div>
              )}

              {/* Search & Subject Filter */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#7B6E94] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isAr ? 'ابحث في ملخصاتك أو المواد...' : 'Search summaries or subjects...'
                    }
                    className="w-full min-h-[44px] ps-10 pe-3.5 rounded-xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] text-sm"
                  />
                </div>

                {savedSubjects.length > 0 && (
                  <select
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    aria-label={isAr ? 'تصفية حسب المادة' : 'Filter by subject'}
                    className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] text-sm"
                  >
                    <option value="all">{isAr ? 'كل المواد' : 'All Subjects'}</option>
                    {savedSubjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {loadingSaved ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="h-40 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
                  <div className="h-40 rounded-3xl bg-white dark:bg-[#191327] border border-[#E7E2F1] dark:border-[#2C2244] animate-pulse" />
                </div>
              ) : filteredSaved.length === 0 ? (
                <div className="bg-white dark:bg-[#191327] rounded-3xl p-10 border border-[#E7E2F1] dark:border-[#2C2244] text-center space-y-3">
                  <BookOpen className="w-10 h-10 text-[#4F2987]/45 dark:text-[#E4C981]/45 mx-auto" />
                  <p className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB]">
                    {searchQuery || subjectFilter !== 'all'
                      ? isAr
                        ? 'لا توجد ملخصات مطابقة للبحث.'
                        : 'No matching summaries found.'
                      : isAr
                      ? 'لا توجد ملخصات محفوظة بعد.'
                      : 'No saved summaries yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setMainTab('summarize')}
                    className="min-h-[42px] px-5 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    {isAr ? 'لخّص محاضرتك الأولى' : 'Summarize your first lecture'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredSaved.map((item) => (
                    <div
                      key={item.id}
                      className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                          {item.subject && (
                            <span className="px-2 py-0.5 rounded-md bg-[#EFE9F9] dark:bg-[#2B1F46] text-[#4F2987] dark:text-[#E4C981]">
                              {item.subject}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-md bg-[#F5F2FA] dark:bg-[#221A34] text-[#6D6282] dark:text-[#B4A7C7] inline-flex items-center gap-1">
                            {item.storageMode === 'cloud' ? (
                              <Cloud className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <HardDrive className="w-3 h-3 text-amber-600" />
                            )}
                            {item.storageMode === 'cloud'
                              ? isAr
                                ? 'سحابي'
                                : 'Synced'
                              : isAr
                              ? 'محلي'
                              : 'Local'}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#7A6F8E] dark:text-[#9D92B2] tabular-nums shrink-0">
                          {new Date(item.createdAt).toLocaleDateString(
                            isAr ? 'ar-SY' : 'en-US'
                          )}
                        </span>
                      </div>

                      <h3 className="text-base font-extrabold text-[#1A1328] dark:text-[#F4EFFB] leading-snug">
                        {item.title}
                      </h3>

                      <p className="text-xs text-[#5C5172] dark:text-[#B8AECB] line-clamp-3 leading-relaxed flex-1">
                        {item.executive_summary}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFEAF6] dark:border-[#2A2040]">
                        <button
                          type="button"
                          onClick={() => setOpenedSaved(item)}
                          className="min-h-[38px] px-4 rounded-xl bg-[#EFE9F9] dark:bg-[#2B1F46] text-[#4F2987] dark:text-[#E4C981] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{isAr ? 'فتح الملخص' : 'Open Summary'}</span>
                        </button>

                        {confirmDeleteId === item.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => handleDeleteSaved(item)}
                              className="min-h-[34px] px-3 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              {deletingId === item.id
                                ? '...'
                                : isAr
                                ? 'تأكيد'
                                : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-[#F4F0FA] dark:bg-[#271D3D] text-[11px] font-semibold cursor-pointer"
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={isAr ? 'حذف الملخص' : 'Delete summary'}
                            className="min-w-[38px] min-h-[38px] rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
