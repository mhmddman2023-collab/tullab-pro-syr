import type { Language, RouteId } from '../types';

export type RobotState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface LocalIntentResponse {
  intentId: string;
  reply: string;
  route?: RouteId;
  routeLabel?: string;
}

interface IntentRule {
  id: string;
  keywordsAr: string[];
  keywordsEn: string[];
  replyAr: string;
  replyEn: string;
  route?: RouteId;
  routeLabelAr?: string;
  routeLabelEn?: string;
}

const INTENT_RULES: IntentRule[] = [
  {
    id: 'greeting',
    keywordsAr: ['مرحبا', 'اهلا', 'هلا', 'السلام عليكم', 'سلام', 'صباح الخير', 'مساء الخير', 'كيفك', 'شو اخبارك'],
    keywordsEn: ['hello', 'hi', 'hey', 'good morning', 'good evening', 'how are you'],
    replyAr:
      'أهلاً وسهلاً! أنا مساعد طلاب برو المحلي. يمكنني شرح الجامعات، العروض، دليل الطالب، الملف الشخصي، المحاضرات، الملخصات، الاختبارات، الدعم والشكاوى، وتغيير اللغة.',
    replyEn:
      "Hello! I'm your local TULLAB PRO assistant. I can guide you through universities, offers, the student directory, your profile, lectures, summaries, quizzes, support, and language settings.",
  },
  {
    id: 'universities',
    keywordsAr: ['جامع', 'جامعات', 'كليه', 'كليات', 'معهد عالي', 'محافظ', 'محافظات', 'معلومات الجامعه', 'وين الجامعات'],
    keywordsEn: ['university', 'universities', 'college', 'faculty', 'faculties', 'governorate', 'campus'],
    replyAr:
      'في قسم الجامعات يمكنك تصفح المحافظات السورية الأربع عشرة والجامعات الحكومية والمعاهد العليا المعتمدة، والبحث حسب المحافظة أو اسم المؤسسة للاطلاع على معلوماتها الأساسية.',
    replyEn:
      'In the Universities section you can browse all 14 Syrian governorates, recognized public universities, SVU, and higher institutes, and search by governorate or name to view their details.',
    route: 'universities',
    routeLabelAr: 'فتح الجامعات',
    routeLabelEn: 'Open Universities',
  },
  {
    id: 'offers',
    keywordsAr: ['عرض', 'عروض', 'خصم', 'خصومات', 'تخفيض', 'قريب مني', 'كوبون', 'وفر'],
    keywordsEn: ['offer', 'offers', 'discount', 'discounts', 'deal', 'deals', 'near me', 'save'],
    replyAr:
      'في قسم العروض يمكنك اكتشاف الخصومات الطلابية المعتمدة والبحث عنها أو تصفيتها حسب التصنيف والمحافظة أو ترتيبها حسب القرب منك. تظهر العروض المعتمدة والمنشورة فقط، وحفظها في المفضلة متاح للأعضاء.',
    replyEn:
      'In the Offers section you can discover verified student discounts, filter by category or governorate, or sort by distance near you. Only approved published offers are displayed, and signed-in members can save favorites.',
    route: 'offers',
    routeLabelAr: 'تصفح العروض',
    routeLabelEn: 'Browse Offers',
  },
  {
    id: 'directory',
    keywordsAr: [
      'دليل الطالب',
      'دليل',
      'متجر',
      'متاجر',
      'مطعم',
      'مطاعم',
      'مقهى',
      'مقاهي',
      'كافيه',
      'مكتب',
      'مكتبات',
      'قرطاسيه',
      'معاهد تعليميه',
      'خدمات طلابيه',
      'فندق',
      'فنادق',
    ],
    keywordsEn: [
      'student directory',
      'directory',
      'store',
      'stores',
      'restaurant',
      'restaurants',
      'cafe',
      'cafes',
      'bookstore',
      'bookstores',
      'stationery',
      'institute',
      'hotel',
      'hotels',
    ],
    replyAr:
      'دليل الطالب يجمع تسعة تصنيفات في مكان واحد: المتاجر، المطاعم، المقاهي، المكتبات، القرطاسية، المعاهد التعليمية، الخدمات الطلابية، الفنادق، ورابط مباشر لقسم الجامعات دون تكرار. تظهر الجهات المعتمدة والمفعّلة فقط مع بيانات التواصل والخرائط عند توفرها.',
    replyEn:
      'The Student Directory organizes nine categories in one place: stores, restaurants, cafés, bookstores, stationery shops, educational institutes, student services, hotels, plus a direct link to Universities without duplicates. Only active verified listings appear with available contact and map links.',
    route: 'directory',
    routeLabelAr: 'فتح دليل الطالب',
    routeLabelEn: 'Open Student Directory',
  },
  {
    id: 'profile',
    keywordsAr: ['حسابي', 'حساب', 'الملف الشخصي', 'ملف', 'بياناتي', 'معلوماتي', 'اسمي', 'هاتفي', 'تعديل الحساب', 'صورتي'],
    keywordsEn: ['profile', 'account', 'my info', 'personal info', 'edit name', 'phone number', 'my data', 'avatar'],
    replyAr:
      'الملف الشخصي هو المكان الوحيد لعرض وتعديل بياناتك الشخصية والأكاديمية مثل الاسم الكامل، رقم الهاتف، المحافظة، الجامعة، الكلية، الاختصاص، اللغة المفضلة، والصورة الشخصية. البريد الإلكتروني ورصيد النقاط ورمز الإحالة محمية للعرض فقط.',
    replyEn:
      'Your Student Profile is the single place to view and update your personal and academic info, including full name, phone, governorate, university, faculty, major, preferred language, and photo. Your email, points balance, and referral code remain read-only.',
    route: 'profile',
    routeLabelAr: 'فتح الملف الشخصي',
    routeLabelEn: 'Open My Profile',
  },
  {
    id: 'summaries',
    keywordsAr: ['ملخص', 'ملخصات', 'تلخيص', 'لخص', 'استخرج الافكار', 'مصطلحات', 'مفاهيم'],
    keywordsEn: ['summary', 'summaries', 'summarize', 'key ideas', 'glossary', 'concepts'],
    replyAr:
      'في قسم الملخصات داخل مساعد الدراسة الذكي يمكنك إنشاء ملخصات منظمة مع الأفكار الرئيسية والأقسام والمصطلحات وأسئلة المراجعة من نص المحاضرة أو ملفات PDF والصور، والرجوع إلى ملخصاتك المحفوظة. هذه الميزة تتطلب تسجيل الدخول وتفعيل الحساب.',
    replyEn:
      'Inside the AI Study Assistant you can generate structured summaries with key ideas, sections, glossaries, and practice questions from lecture text, PDFs, or images, and revisit your saved summaries. Sign-in and email verification are required.',
    route: 'study',
    routeLabelAr: 'فتح الملخصات',
    routeLabelEn: 'Open Summaries',
  },
  {
    id: 'lectures',
    keywordsAr: ['محاضره', 'محاضرات', 'محاضراتي', 'دراسه', 'مساعد الدراسة', 'المساعد الذكي', 'pdf', 'رفع محاضره'],
    keywordsEn: ['lecture', 'lectures', 'study', 'study assistant', 'upload lecture', 'pdf', 'notes'],
    replyAr:
      'يمكنك الوصول إلى محاضراتك المحفوظة أو إدخال محاضرة جديدة كنص أو ملف PDF أو صورة عبر مساعد الدراسة الذكي. هذه الميزة متاحة للأعضاء المسجلين والمفعّلين فقط.',
    replyEn:
      'You can access your saved lectures or add a new lecture as text, PDF, or an image inside the AI Study Assistant. This feature is available to signed-in, verified members.',
    route: 'study',
    routeLabelAr: 'فتح المحاضرات',
    routeLabelEn: 'Open Lectures',
  },
  {
    id: 'quizzes',
    keywordsAr: ['اختبار', 'اختبارات', 'امتحان', 'كويز', 'اسئله', 'تدريب', 'نتيجه', 'اختبر'],
    keywordsEn: ['quiz', 'quizzes', 'test', 'tests', 'exam', 'practice', 'score'],
    replyAr:
      'في قسم الاختبارات يمكنك التدرب عبر الاختبارات المرتبطة بمحاضراتك، وتسليم إجاباتك لعرض النتيجة والشروحات وكسب النقاط ومتابعة سجل محاولاتك السابقة. يتطلب ذلك حساباً مفعّلاً.',
    replyEn:
      'In the Quizzes section you can practice with quizzes generated from your lectures, submit answers to view scores and explanations, earn points, and review past attempts. A verified account is required.',
    route: 'quizzes',
    routeLabelAr: 'بدء اختبار',
    routeLabelEn: 'Start a Quiz',
  },
  {
    id: 'rewards',
    keywordsAr: ['نقطه', 'نقاط', 'مكافاه', 'مكافآت', 'احاله', 'إحالة', 'دعوه', 'رمز الاحاله'],
    keywordsEn: ['point', 'points', 'reward', 'rewards', 'referral', 'invite code'],
    replyAr:
      'تجد رصيد نقاطك وسجل معاملات المكافآت ورمز الدعوة الخاص بك في قسم النقاط والمكافآت.',
    replyEn:
      'You can check your points balance, transaction ledger, and referral code in the Points & Rewards section.',
    route: 'rewards',
    routeLabelAr: 'فتح المكافآت',
    routeLabelEn: 'Open Rewards',
  },
  {
    id: 'favorites',
    keywordsAr: ['مفضله', 'المفضلة', 'محفوظه', 'محفوظات'],
    keywordsEn: ['favorite', 'favorites', 'favourite', 'saved offers', 'bookmark'],
    replyAr:
      'تجد العروض المعتمدة التي حفظتها للرجوع السريع داخل قسم المفضلة.',
    replyEn:
      'Your saved verified offers appear for quick access inside the Favorites section.',
    route: 'favorites',
    routeLabelAr: 'فتح المفضلة',
    routeLabelEn: 'Open Favorites',
  },
  {
    id: 'news',
    keywordsAr: ['خبر', 'اخبار', 'أخبار', 'اعلان', 'إعلانات', 'منحه', 'منح'],
    keywordsEn: ['news', 'announcement', 'announcements', 'scholarship', 'scholarships'],
    replyAr:
      'في قسم الأخبار يمكنك متابعة الإعلانات الجامعية والأخبار التعليمية والمنح المعتمدة فور نشرها من الإدارة.',
    replyEn:
      'In the News section you can read official university updates, announcements, and verified scholarships as soon as they are published.',
    route: 'news',
    routeLabelAr: 'فتح الأخبار',
    routeLabelEn: 'Open News',
  },
  {
    id: 'support',
    keywordsAr: ['دعم', 'شكوى', 'شكاوي', 'شكاوى', 'مشكله', 'تواصل', 'مساعده فنيه', 'بلاغ'],
    keywordsEn: ['support', 'complaint', 'complaints', 'contact', 'issue', 'problem', 'report', 'help'],
    replyAr:
      'في قسم الدعم والشكاوى يمكنك إرسال شكواك أو ملاحظتك مع مرفق اختياري والحصول على رقم مرجعي لمتابعة حالة الشكوى ورد الإدارة. هذه الميزة متاحة للأعضاء المسجلين والمفعّلين.',
    replyEn:
      'In Support & Complaints you can submit feedback or issues with an optional attachment and track progress using a reference number and team replies. A verified account is required.',
    route: 'complaints',
    routeLabelAr: 'التواصل مع الدعم',
    routeLabelEn: 'Contact Support',
  },
  {
    id: 'language',
    keywordsAr: ['لغه', 'اللغة', 'عربي', 'عربيه', 'انجليزي', 'انكليزي', 'تغيير اللغه', 'ترجمه', 'لغة التطبيق'],
    keywordsEn: ['language', 'arabic', 'english', 'switch language', 'change language'],
    replyAr:
      'يمكنك التبديل فوراً بين اللغة العربية والإنجليزية من صفحة الإعدادات، كما يمكنك حفظ لغتك المفضلة داخل الملف الشخصي.',
    replyEn:
      'You can switch instantly between Arabic and English in Settings, and you can also save your preferred language in your Student Profile.',
    route: 'settings',
    routeLabelAr: 'إعدادات اللغة',
    routeLabelEn: 'Language Settings',
  },
  {
    id: 'settings',
    keywordsAr: ['اعدادات', 'إعدادات', 'مظهر', 'داكن', 'فاتح', 'اشعارات', 'تنبيهات', 'وضع الليلي'],
    keywordsEn: ['settings', 'theme', 'dark mode', 'light mode', 'appearance', 'notification'],
    replyAr:
      'من صفحة الإعدادات يمكنك تغيير لغة التطبيق، والمظهر بين الفاتح والداكن، والتحكم في تنبيهات الإشعارات.',
    replyEn:
      'From Settings you can change the app language, switch between light and dark mode, and manage notification alerts.',
    route: 'settings',
    routeLabelAr: 'فتح الإعدادات',
    routeLabelEn: 'Open Settings',
  },
  {
    id: 'about',
    keywordsAr: [
      'التعرف على التطبيق',
      'تعرف على التطبيق',
      'عن التطبيق',
      'ما هو طلاب برو',
      'ما هو التطبيق',
      'حول التطبيق',
      'شرح التطبيق',
      'فكره التطبيق',
      'من نحن',
    ],
    keywordsEn: [
      'about the app',
      'about app',
      'about tullab pro',
      'what is tullab pro',
      'what is this app',
      'who is it for',
      'overview',
    ],
    replyAr:
      'طلاب برو منصة طلابية سورية مستقلة مصممة لطلاب الجامعات والمعاهد العليا في سوريا. تضم محتوى معتمداً فقط دون عروض أو أخبار وهمية، ويمكنك تصفح الصفحات العامة كزائر أو إنشاء حساب مؤكد البريد لفتح المزايا الخاصة. من الصفحة الرئيسية والشريط الجانبي يمكنك الوصول إلى الجامعات في المحافظات الأربع عشرة، والعروض والخصومات المعتمدة مع البحث وخيار قريب مني، ودليل الطالب الذي يجمع تسعة تصنيفات في مكان واحد، والأخبار الجامعية. كما يضم التطبيق الملف الشخصي لإدارة بياناتك، ومساعد الدراسة الذكي عبر أيقونة الروبوت لتلخيص المحاضرات من نص أو PDF أو صورة وإنشاء الاختبارات وكسب النقاط في المكافآت، وقسم الدعم والشكاوى للتواصل مع الإدارة برقم مرجعي، وتغيير اللغة والمظهر من الإعدادات.',
    replyEn:
      'TULLAB PRO is an independent Syrian student platform built for university and higher-institute students in Syria. It shows verified approved content only, with no mock offers or fake news. Guests can browse public pages freely, and verified email accounts unlock private features. From Home and navigation you can access Universities across all 14 governorates, verified student Offers with search and Near Me sorting, the unified Student Directory covering nine categories, and official News. You can also manage your Student Profile, use the purple robot Study Assistant for lecture summaries from text, PDF, or images plus Quizzes and Rewards points, contact Support & Complaints with a reference number, and switch language or theme in Settings.',
    route: 'about',
    routeLabelAr: 'صفحة حول التطبيق',
    routeLabelEn: 'Open About Page',
  },
  {
    id: 'guide',
    keywordsAr: ['دليل الاستخدام', 'كيف استخدم', 'خطوات الاستخدام', 'مساعده الاستخدام'],
    keywordsEn: ['user guide', 'how to use', 'tutorial'],
    replyAr:
      'تجد شرحاً بسيطاً لخطوات استخدام كل ميزة في دليل الاستخدام، ونبذة عن رسالة المنصة في صفحة حول التطبيق.',
    replyEn:
      'You can find simple step-by-step instructions in the User Guide and learn about the platform mission on the About page.',
    route: 'guide',
    routeLabelAr: 'فتح دليل الاستخدام',
    routeLabelEn: 'Open User Guide',
  },
];

const FOLLOW_UP_OPEN_AR = ['افتحه', 'افتحها', 'افتح القسم', 'وديني', 'خذني', 'وين بلاقيها', 'وين موجود'];
const FOLLOW_UP_OPEN_EN = ['open it', 'take me there', 'go there', 'show me'];

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFirstName(fullName: string | null | undefined): string {
  const cleaned = (fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return cleaned.split(' ')[0] || '';
}

export function buildWelcomeGreeting(lang: Language, firstName: string): string {
  if (lang === 'ar') {
    return firstName
      ? `أهلاً وسهلاً يا ${firstName}! أنا مساعدك الذكي في تطبيق طلاب برو. كيف فيني ساعدك اليوم؟`
      : 'أهلاً وسهلاً بك في طلاب برو! أنا مساعدك الطلابي الذكي. كيف يمكنني مساعدتك اليوم؟';
  }
  return firstName
    ? `Hello, ${firstName}! Welcome to TULLAB PRO. I'm your student assistant. How can I help you today?`
    : "Hello! Welcome to TULLAB PRO. I'm your student assistant. How can I help you today?";
}

export function resolveLocalIntent(
  input: string,
  lang: Language,
  lastIntentId?: string | null
): LocalIntentResponse {
  const normalized = normalizeText(input);

  if (!normalized) {
    return {
      intentId: 'empty',
      reply:
        lang === 'ar'
          ? 'يرجى كتابة سؤال قصير أو اختيار أحد الأسئلة السريعة بالأسفل.'
          : 'Please type a short question or pick one of the quick questions below.',
    };
  }

  // Handle simple follow-up context during the active session
  if (lastIntentId) {
    const isFollowUp =
      FOLLOW_UP_OPEN_AR.some((p) => normalized.includes(normalizeText(p))) ||
      FOLLOW_UP_OPEN_EN.some((p) => normalized.includes(normalizeText(p)));
    if (isFollowUp) {
      const prevRule = INTENT_RULES.find((r) => r.id === lastIntentId);
      if (prevRule && prevRule.route) {
        return {
          intentId: prevRule.id,
          reply:
            lang === 'ar'
              ? `تفضل، اضغط على زر «${prevRule.routeLabelAr}» بالأسفل للانتقال مباشرة.`
              : `Sure! Tap "${prevRule.routeLabelEn}" below to jump right there.`,
          route: prevRule.route,
          routeLabel: lang === 'ar' ? prevRule.routeLabelAr : prevRule.routeLabelEn,
        };
      }
    }
  }

  for (const rule of INTENT_RULES) {
    const arHit = rule.keywordsAr.some((kw) => normalized.includes(normalizeText(kw)));
    const enHit = rule.keywordsEn.some((kw) => normalized.includes(normalizeText(kw)));
    if (arHit || enHit) {
      return {
        intentId: rule.id,
        reply: lang === 'ar' ? rule.replyAr : rule.replyEn,
        route: rule.route,
        routeLabel: lang === 'ar' ? rule.routeLabelAr : rule.routeLabelEn,
      };
    }
  }

  return {
    intentId: 'fallback',
    reply:
      lang === 'ar'
        ? 'هذا المساعد محلي ومحدود ولا يستخدم ذكاءً اصطناعياً سحابياً. يمكنني مساعدتك في: الجامعات، العروض، دليل الطالب، الملف الشخصي، المحاضرات، الملخصات، الاختبارات، الدعم والشكاوى، وتغيير اللغة.'
        : "I'm a limited local assistant without cloud AI. I can help you with: universities, offers, the student directory, profile, lectures, summaries, quizzes, support & complaints, and changing the language.",
  };
}

// All 10 Smart Quick Questions (9 original preserved + 10th "التعرّف على التطبيق" / "About the App")
export function getVoiceQuickReplies(
  lang: Language
): Array<{ id: string; label: string; query: string }> {
  if (lang === 'ar') {
    return [
      { id: 'universities', label: 'الجامعات', query: 'اشرح لي قسم الجامعات' },
      { id: 'offers', label: 'العروض', query: 'اشرح لي قسم العروض' },
      { id: 'directory', label: 'دليل الطالب', query: 'اشرح لي دليل الطالب' },
      { id: 'profile', label: 'الملف الشخصي', query: 'اشرح لي الملف الشخصي' },
      { id: 'lectures', label: 'المحاضرات', query: 'اشرح لي قسم المحاضرات' },
      { id: 'summaries', label: 'الملخصات', query: 'اشرح لي قسم الملخصات' },
      { id: 'quizzes', label: 'الاختبارات', query: 'اشرح لي قسم الاختبارات' },
      { id: 'support', label: 'الدعم والشكاوى', query: 'اشرح لي الدعم والشكاوى' },
      { id: 'language', label: 'تغيير اللغة', query: 'كيف أغير اللغة؟' },
      { id: 'about', label: 'التعرّف على التطبيق', query: 'التعرّف على التطبيق' },
    ];
  }
  return [
    { id: 'universities', label: 'Universities', query: 'Explain the Universities section' },
    { id: 'offers', label: 'Offers', query: 'Explain the Offers section' },
    { id: 'directory', label: 'Student Directory', query: 'Explain the Student Directory' },
    { id: 'profile', label: 'Student Profile', query: 'Explain the Student Profile' },
    { id: 'lectures', label: 'Lectures', query: 'Explain the Lectures section' },
    { id: 'summaries', label: 'Summaries', query: 'Explain the Summaries section' },
    { id: 'quizzes', label: 'Exams', query: 'Explain the Exams section' },
    { id: 'support', label: 'Support and Complaints', query: 'Explain Support and Complaints' },
    { id: 'language', label: 'Change Language', query: 'How do I change the language?' },
    { id: 'about', label: 'About the Application', query: 'Tell me about the application' },
  ];
}

// Keep normal replies (and personalized greetings) as a single utterance for reliable iOS Safari playback
export function splitIntoSpeechSegments(text: string, maxLen = 280): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const rawParts = cleaned
    .split(/(?<=[.!?؟!،؛:])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const segments: string[] = [];
  let buffer = '';
  for (const part of rawParts) {
    if (!buffer) {
      buffer = part;
    } else if (buffer.length + 1 + part.length <= maxLen) {
      buffer = `${buffer} ${part}`;
    } else {
      segments.push(buffer);
      buffer = part;
    }
  }
  if (buffer) segments.push(buffer);
  return segments.length > 0 ? segments : [cleaned];
}
