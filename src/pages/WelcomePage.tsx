import { BookOpen, GraduationCap, Tag, ShieldCheck, ArrowLeft, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { BrandMark } from '../components/BrandMark';

export function WelcomePage() {
  const { navigate, t, lang, setLang } = useApp();
  const { isAuthenticated, hasAccountHistory } = useAuth();
  const canShowGuestBtn = !isAuthenticated && !hasAccountHistory;

  const enterApp = (target: 'home' | 'login' | 'register') => {
    try {
      window.localStorage.setItem('tp-seen-welcome', '1');
    } catch {
      // Ignore storage errors
    }
    navigate(target, { bypassGate: true });
  };

  const pillars = [
    {
      icon: GraduationCap,
      title: lang === 'ar' ? 'الجامعات والمحافظات' : 'Universities & Governorates',
      desc: lang === 'ar' ? 'دليل المحافظات الـ 14 والجامعات والمعاهد المعتمدة.' : 'All 14 governorates and recognized universities.',
    },
    {
      icon: Tag,
      title: lang === 'ar' ? 'عروض موثّقة فقط' : 'Verified Offers Only',
      desc: lang === 'ar' ? 'خصومات حصرية معتمدة من شركاء حقيقيين للطلاب.' : 'Exclusive discounts approved from verified partners.',
    },
    {
      icon: BookOpen,
      title: lang === 'ar' ? 'مساعد الدراسة الذكي' : 'AI Study Assistant',
      desc: lang === 'ar' ? 'تلخيص المحاضرات واختبارات تدريبية من النص أو PDF.' : 'Lecture summaries and quizzes from text or PDFs.',
    },
    {
      icon: ShieldCheck,
      title: lang === 'ar' ? 'خصوصية وأمان' : 'Privacy & Security',
      desc: lang === 'ar' ? 'بياناتك الدراسية ومكافآتك محمية بالكامل لكل حساب.' : 'Your study records and rewards remain strictly private.',
    },
  ];

  return (
    <div className="min-h-[100dvh] flex flex-col lg:flex-row bg-[#F6F5F9] dark:bg-[#0D0A14]">
      {/* Visual Hero Panel */}
      <div className="tp-splash-wallpaper lg:w-1/2 p-8 lg:p-14 flex flex-col justify-between text-white min-h-[340px] lg:min-h-[100dvh]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandMark size={44} variant="gold" />
            <div>
              <div className="text-base font-bold leading-tight">{t.brand}</div>
              <div className="text-[11px] tracking-[0.14em] text-[#E4C981]">{t.brandEn}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {lang === 'ar' ? 'English' : 'العربية'}
          </button>
        </div>

        <div className="my-10 lg:my-0 max-w-lg">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-tight mb-4 text-white">
            {t.welcomeTitle}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-white/85">
            {t.welcomeSubtitle}
          </p>
        </div>

        <div className="hidden lg:block text-xs text-white/65">
          {t.tagline}
        </div>
      </div>

      {/* Onboarding & Actions Panel */}
      <div className="flex-1 flex flex-col justify-center p-6 sm:p-10 lg:p-14 tp-lattice-bg">
        <div className="w-full max-w-lg mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
            {pillars.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="bg-white dark:bg-[#191327] rounded-2xl p-5 border border-[#E7E2F1] dark:border-[#2C2244]"
              >
                <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center mb-3">
                  <Icon className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-bold text-[#1A1328] dark:text-[#F4EFFB] mb-1">
                  {title}
                </h2>
                <p className="text-xs leading-relaxed text-[#5C5172] dark:text-[#B8AECB]">
                  {desc}
                </p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            {canShowGuestBtn && (
              <button
                type="button"
                onClick={() => enterApp('home')}
                className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{t.startExploring}</span>
                {lang === 'ar' ? (
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                ) : (
                  <ArrowRight className="w-4 h-4 shrink-0" />
                )}
              </button>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => enterApp('login')}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white dark:bg-[#191327] border border-[#D8CFE8] dark:border-[#34294F] text-[#2E1750] dark:text-[#F2EEF8] hover:border-[#4F2987] font-semibold text-sm transition-colors cursor-pointer"
              >
                {t.signIn}
              </button>
              <button
                type="button"
                onClick={() => enterApp('register')}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-[#EFE9F9] dark:bg-[#281E3E] text-[#4F2987] dark:text-[#E4C981] hover:bg-[#E4DAF6] dark:hover:bg-[#32264D] font-semibold text-sm transition-colors cursor-pointer"
              >
                {t.createAccount}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
