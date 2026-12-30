import type {
  DifficultConcept,
  GlossaryItem,
  Language,
  PracticeQuestion,
  StudySection,
} from '../types';

export interface SavedSummaryItem {
  id: string;
  lectureId: string;
  title: string;
  subject: string | null;
  language: Language;
  sourceType: 'text' | 'pdf' | 'image' | 'camera';
  createdAt: string;
  storageMode: 'cloud' | 'local';
  quizId?: string | null;
  executive_summary: string;
  key_ideas: string[];
  sections: StudySection[];
  difficult_concepts: DifficultConcept[];
  glossary: GlossaryItem[];
  study_tips: string[];
  practice_questions: PracticeQuestion[];
}

function getLocalKey(userId: string): string {
  return `tp-study-saved-local-${userId}`;
}

export function loadLocalSavedSummaries(userId: string): SavedSummaryItem[] {
  try {
    const raw = window.localStorage.getItem(getLocalKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({ ...item, storageMode: 'local' as const }));
  } catch {
    return [];
  }
}

export function saveLocalSummary(
  userId: string,
  item: Omit<SavedSummaryItem, 'storageMode'>
): SavedSummaryItem {
  const list = loadLocalSavedSummaries(userId);
  const record: SavedSummaryItem = { ...item, storageMode: 'local' };
  const next = [record, ...list.filter((s) => s.id !== item.id)].slice(0, 50);
  try {
    window.localStorage.setItem(getLocalKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
  return record;
}

export function deleteLocalSummary(userId: string, id: string): void {
  const list = loadLocalSavedSummaries(userId);
  const next = list.filter((s) => s.id !== id && s.lectureId !== id);
  try {
    window.localStorage.setItem(getLocalKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}
