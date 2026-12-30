import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/BrandMark';

export function AboutPage() {
  const { lang, navigate, t } = useApp();
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="space-y-6 animate-fade-up">
      <button
        type="button"
        onClick={() => navigate('settings')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] cursor-pointer"
      >
        <BackIcon className="w-4 h-4" />
        <span>{t.common.back}</span>
      </button>

      <div className="tp-hero-wallpaper rounded-3xl p-8 text-white flex flex-col sm:flex-row items-center gap-5">
        <BrandMark size={68} variant="gold" />
        <div className="text-center sm:text-start">
          <h1 className="text-2xl font-extrabold">{t.brand}</h1>
          <p className="text-xs tracking-[0.16em] text-[#E4C981] mt-1">{t.brandEn}</p>
          <p className="text-sm text-white/85 mt-2 max-w-xl leading-relaxed">
            {lang === 'ar'
              ? 'منصة طلابية سورية مستقلة تهدف إلى تسهيل حياة الطالب الجامعي من خلال دليل الجامعات والمحافظات، والعروض والخصومات المعتمدة، ومساعد الدراسة الذكي، ونظام النقاط والمكافآت.'
              : 'An independent Syrian student platform built to support university life with a verified directory of universities and governorates, approved discounts, an AI study assistant, and rewards.'}
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] space-y-3 text-sm leading-relaxed text-[#4E4364] dark:text-[#C5BCD9]">
        <h2 className="text-base font-bold text-[#1A1328] dark:text-[#F4EFFB]">
          {lang === 'ar' ? 'مبادئنا' : 'Our Principles'}
        </h2>
        <p>
          {lang === 'ar'
            ? 'لا يعرض التطبيق أي عروض أو أخبار أو شركاء وهميين. جميع الخصومات والأخبار الجامعية تُراجع وتُعتمد قبل نشرها للطلاب.'
            : 'The app never displays mock offers, fake news, or unverified partners. All discounts and announcements are reviewed before publication.'}
        </p>
        <p>
          {lang === 'ar'
            ? 'خصوصية الطالب وأمان بياناته الدراسية أولوية أساسية: كل طالب يمتلك مساحته الخاصة للمحاضرات والاختبارات والمفضلة والشكاوى.'
            : 'Student privacy and data security come first: every member has an isolated private space for lectures, quizzes, favorites, and support requests.'}
        </p>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  const { lang, navigate, t } = useApp();
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="space-y-6 animate-fade-up">
      <button
        type="button"
        onClick={() => navigate('settings')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] cursor-pointer"
      >
        <BackIcon className="w-4 h-4" />
        <span>{t.common.back}</span>
      </button>

      <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 sm:p-8 border border-[#E7E2F1] dark:border-[#2C2244] space-y-4">
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.settings.privacy}
        </h1>
        <div className="space-y-3 text-sm leading-loose text-[#4E4364] dark:text-[#C5BCD9]">
          <p>
            {lang === 'ar'
              ? 'نجمع فقط البيانات اللازمة لإنشاء حسابك وتخصيص تجربتك الجامعية مثل الاسم الكامل والبريد الإلكتروني والمحافظة والجامعة والاختصاص.'
              : 'We only collect information required to manage your student account and university experience, such as full name, email, governorate, university, and major.'}
          </p>
          <p>
            {lang === 'ar'
              ? 'تبقى المحاضرات والملخصات والاختبارات والمفضلة والشكاوى مرتبطة بحسابك فقط ولا يمكن لأي مستخدم آخر الاطلاع عليها.'
              : 'Your lectures, summaries, quizzes, favorites, and complaints remain strictly private to your account and cannot be viewed by other users.'}
          </p>
          <p>
            {lang === 'ar'
              ? 'يُستخدم الموقع الجغرافي فقط عند الضغط على زر «قريب مني» وبعد موافقتك الصريحة لترتيب العروض المعتمدة حسب المسافة.'
              : 'Location data is used only when you click “Near Me” and grant permission, strictly to sort verified offers by distance.'}
          </p>
        </div>
      </div>
    </div>
  );
}

export function TermsPage() {
  const { lang, navigate, t } = useApp();
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="space-y-6 animate-fade-up">
      <button
        type="button"
        onClick={() => navigate('settings')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] cursor-pointer"
      >
        <BackIcon className="w-4 h-4" />
        <span>{t.common.back}</span>
      </button>

      <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 sm:p-8 border border-[#E7E2F1] dark:border-[#2C2244] space-y-4">
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.settings.terms}
        </h1>
        <div className="space-y-3 text-sm leading-loose text-[#4E4364] dark:text-[#C5BCD9]">
          <p>
            {lang === 'ar'
              ? 'يتطلب استخدام خدمات الأعضاء (مساعد الدراسة، الاختبارات، النقاط، المفضلة، الشكاوى) تسجيل الدخول بحساب مؤكد البريد الإلكتروني.'
              : 'Using member features (AI Study Assistant, quizzes, rewards, favorites, and complaints) requires signing in with a confirmed email address.'}
          </p>
          <p>
            {lang === 'ar'
              ? 'تُحتسب نقاط المكافآت والإحالات تلقائياً وفق شروط الاستخدام، ويُحظر أي تلاعب أو إنشاء حسابات وهمية.'
              : 'Reward and referral points are calculated automatically under our terms of use. Any abuse or creation of fraudulent accounts is prohibited.'}
          </p>
          <p>
            {lang === 'ar'
              ? 'تُستخدم نتائج مساعد الدراسة الذكي كأداة تعليمية مساعدة، ويُنصح دائماً بمراجعة المراجع الجامعية الرسمية.'
              : 'AI Study Assistant outputs are meant as a study aid; always cross-check with your official university references.'}
          </p>
        </div>
      </div>
    </div>
  );
}

export function UserGuidePage() {
  const { lang, navigate, t } = useApp();
  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const steps =
    lang === 'ar'
      ? [
          {
            title: '1. تصفح العروض والتصنيفات',
            desc: 'من الصفحة الرئيسية يمكنك قراءة آخر الأخبار، البحث في العروض أو تفعيل «قريب مني»، والتنقل بين التصنيفات الثمانية للوصول إلى العروض المعتمدة.',
          },
          {
            title: '2. إنشاء حساب وتأكيد البريد',
            desc: 'يمكنك تصفح الصفحات العامة كزائر، وعند إنشاء حساب وتأكيد بريدك الإلكتروني تُفتح لك المفضلة ومساعد الدراسة والنقاط والشكاوى.',
          },
          {
            title: '3. استخدام مساعد الدراسة الذكي',
            desc: 'اضغط على أيقونة الروبوت البنفسجي وسط الشريط السفلي، ثم أدخل نص المحاضرة أو ارفع ملف PDF أو صورة للحصول على ملخص وأفكار رئيسية ومصطلحات واختبار تفاعلي.',
          },
          {
            title: '4. الاختبارات وكسب النقاط',
            desc: 'اجتز الاختبارات المستخرجة من محاضراتك أو شارك رمز الإحالة الخاص بك مع زملائك لمتابعة رصيدك من صفحة النقاط والمكافآت.',
          },
          {
            title: '5. تقديم الشكاوى ومتابعتها',
            desc: 'أرسل ملاحظاتك أو مشكلاتك عبر صفحة الشكاوى لتحصل على رقم مرجعي فريد يتيح لك متابعة حالة المعالجة ورد الإدارة.',
          },
        ]
      : [
          {
            title: '1. Explore Offers & Categories',
            desc: 'Read latest news on Home, tap Search Offers or Near Me, and browse all eight ordered categories to find approved student discounts.',
          },
          {
            title: '2. Create & Verify Your Account',
            desc: 'Guests can browse public pages freely. Verify your email to unlock Favorites, AI Study Assistant, Points & Rewards, and Complaints.',
          },
          {
            title: '3. AI Study Assistant',
            desc: 'Tap the floating robot button in the bottom bar, provide lecture text, a PDF, or an image, and receive structured summaries, glossaries, and quizzes.',
          },
          {
            title: '4. Quizzes & Rewards',
            desc: 'Complete quizzes generated from your lectures or share your referral code with classmates to track points in the Rewards page.',
          },
          {
            title: '5. Support & Complaints',
            desc: 'Submit support requests to receive a unique reference number and track updates and replies inside your account.',
          },
        ];

  return (
    <div className="space-y-6 animate-fade-up">
      <button
        type="button"
        onClick={() => navigate('settings')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] cursor-pointer"
      >
        <BackIcon className="w-4 h-4" />
        <span>{t.common.back}</span>
      </button>

      <div className="space-y-1">
        <h1 className="text-2xl font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
          {t.settings.userGuide}
        </h1>
        <p className="text-sm text-[#5C5172] dark:text-[#B8AECB]">{t.settings.userGuideDesc}</p>
      </div>

      <div className="space-y-3">
        {steps.map((s) => (
          <div
            key={s.title}
            className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] space-y-1.5 shadow-sm"
          >
            <h2 className="text-base font-bold text-[#2E1750] dark:text-[#E4C981]">{s.title}</h2>
            <p className="text-sm leading-relaxed text-[#4E4364] dark:text-[#C5BCD9]">{s.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
