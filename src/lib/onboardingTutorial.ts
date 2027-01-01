import type { Language } from '../types';

export const TUTORIAL_VERSION = 1;
const STORAGE_PREFIX = 'tp-onboarding-tutorial:v';

export interface StoredTutorialState {
  completed: boolean;
  status: 'completed' | 'skipped';
  completedAt: string;
  version: number;
}

export interface TutorialStep {
  id: string;
  /** CSS selectors checked in order; the first visible element in the DOM is highlighted. */
  selectors: string[];
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  mobileHintAr?: string;
  mobileHintEn?: string;
  icon: 'home' | 'bell' | 'bot' | 'user' | 'award' | 'settings';
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'home',
    selectors: ['[data-tour="home-desktop"]', '[data-tour="home-mobile"]'],
    titleAr: 'الصفحة الرئيسية',
    titleEn: 'Home',
    bodyAr:
      'من هنا تبدأ جولتك اليومية: آخر الأخبار الجامعية، العروض المعتمدة، البحث السريع، والوصول إلى التصنيفات.',
    bodyEn:
      'Your daily starting point for latest university updates, approved student offers, quick search, and categories.',
    icon: 'home',
  },
  {
    id: 'notifications',
    selectors: ['[data-tour="notifications-header"]'],
    titleAr: 'الإشعارات',
    titleEn: 'Notifications',
    bodyAr:
      'يعرض هذا الزر تنبيهاتك الخاصة وإيصالات المشتريات وتحديثات المكافآت. يظهر رقم بعدد الإشعارات غير المقروءة ويتحدث تلقائياً.',
    bodyEn:
      'View your personal alerts, purchase receipts, and reward updates. A live badge shows your exact unread count.',
    icon: 'bell',
  },
  {
    id: 'study',
    selectors: ['[data-tour="study-mobile"]', '[data-tour="study-desktop"]'],
    titleAr: 'مساعد الدراسة الذكي',
    titleEn: 'AI Study Assistant',
    bodyAr:
      'اضغط لفتح مساحة الدراسة وتلخيص المحاضرات أو إنشاء اختبارات تفاعلية من النصوص وملفات PDF والصور.',
    bodyEn:
      'Tap to open your study workspace, summarize lectures, and generate interactive quizzes from text, PDFs, or images.',
    icon: 'bot',
  },
  {
    id: 'profile',
    selectors: ['[data-tour="profile-header"]'],
    titleAr: 'الملف الشخصي',
    titleEn: 'Profile',
    bodyAr:
      'إدارة معلوماتك الجامعية، محافظتك، جامعتك، اختصاصك، وصورتك الشخصية بكل سهولة.',
    bodyEn:
      'Manage your academic details, governorate, university, major, and profile photo in one place.',
    icon: 'user',
  },
  {
    id: 'rewards',
    selectors: ['[data-tour="rewards-desktop"]'],
    titleAr: 'النقاط والمكافآت',
    titleEn: 'Points & Rewards',
    bodyAr:
      'تابع رصيد نقاطك، رمز طلاب برو الدائم، سجل الحركات، ورمز الإحالة الخاص بك لمشاركته مع زملائك.',
    bodyEn:
      'Track your points balance, permanent TULLAB PRO ID, activity history, and personal referral code.',
    mobileHintAr: 'على الهاتف يمكنك الوصول إليها بسرعة من تبويب «الإعدادات» ثم «النقاط والمكافآت».',
    mobileHintEn: 'On mobile, open Settings and tap Points & Rewards anytime.',
    icon: 'award',
  },
  {
    id: 'settings',
    selectors: ['[data-tour="settings-desktop"]', '[data-tour="settings-mobile"]'],
    titleAr: 'الإعدادات ورمز QR الخصم',
    titleEn: 'Settings & Discount QR',
    bodyAr:
      'غيّر اللغة والمظهر، فعّل قفل التطبيق، اعرض زر «QR الخصم» من بطاقة حسابك، أو أعد تشغيل هذه الجولة متى شئت.',
    bodyEn:
      'Switch language and theme, manage App Lock, open your Discount QR from your account card, or replay this tour anytime.',
    icon: 'settings',
  },
];

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${TUTORIAL_VERSION}:${userId}`;
}

export function getStoredTutorialState(userId: string | null | undefined): StoredTutorialState | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredTutorialState>;
    if (!parsed || parsed.completed !== true || parsed.version !== TUTORIAL_VERSION) return null;
    return {
      completed: true,
      status: parsed.status === 'skipped' ? 'skipped' : 'completed',
      completedAt:
        typeof parsed.completedAt === 'string' && parsed.completedAt
          ? parsed.completedAt
          : new Date().toISOString(),
      version: TUTORIAL_VERSION,
    };
  } catch {
    return null;
  }
}

export function saveStoredTutorialState(
  userId: string,
  status: 'completed' | 'skipped'
): StoredTutorialState {
  const payload: StoredTutorialState = {
    completed: true,
    status,
    completedAt: new Date().toISOString(),
    version: TUTORIAL_VERSION,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(payload));
    } catch {
      // Ignore quota / privacy mode errors
    }
  }
  return payload;
}

export function hasCompletedTutorial(
  userId: string | null | undefined,
  profileTutorialCompletedAt?: string | null
): boolean {
  if (!userId) return true;
  if (typeof profileTutorialCompletedAt === 'string' && profileTutorialCompletedAt.trim().length > 0) {
    return true;
  }
  return Boolean(getStoredTutorialState(userId)?.completed);
}

/**
 * Formats the unread notifications badge text.
 * Returns null when count <= 0 so the badge hides cleanly.
 */
export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count > 99) return '99+';
  return String(Math.floor(count));
}

export function formatTutorialStepProgress(index: number, total: number, lang: Language): string {
  const current = index + 1;
  return lang === 'ar'
    ? `الخطوة ${current} من ${total}`
    : `Step ${current} of ${total}`;
}
