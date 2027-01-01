import type { ComponentType } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpen,
  Bot,
  CheckCircle2,
  Compass,
  Eye,
  FileCheck2,
  FileText,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Lightbulb,
  Lock,
  MailCheck,
  MapPin,
  MessageSquareWarning,
  QrCode,
  RefreshCw,
  Scale,
  Shield,
  ShieldCheck,
  Sparkles,
  Tag,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BrandMark } from '../components/BrandMark';

interface InfoSection {
  icon: ComponentType<{ className?: string }>;
  title: string;
  body: string;
  bullets?: string[];
  note?: string;
}

function PageBackButton({ onClick, label, isAr }: { onClick: () => void; label: string; isAr: boolean }) {
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 text-xs font-semibold text-[#4F2987] dark:text-[#E4C981] hover:opacity-80 cursor-pointer transition-opacity"
    >
      <BackIcon className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );
}

function SectionCard({ section, number }: { section: InfoSection; number?: string }) {
  const Icon = section.icon;
  return (
    <section className="bg-white dark:bg-[#191327] rounded-3xl p-5 sm:p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-3">
      <div className="flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            {number && (
              <span className="text-[11px] font-extrabold text-[#B7912F] dark:text-[#E4C981] tabular-nums">
                {number}
              </span>
            )}
            <h2 className="text-base font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
              {section.title}
            </h2>
          </div>
          <p className="text-sm leading-loose text-[#4E4364] dark:text-[#C5BCD9]">
            {section.body}
          </p>
        </div>
      </div>

      {section.bullets && section.bullets.length > 0 && (
        <ul className="space-y-2 ps-2 sm:ps-13">
          {section.bullets.map((item) => (
            <li
              key={item}
              className="flex items-start gap-2.5 text-sm leading-relaxed text-[#4E4364] dark:text-[#C5BCD9]"
            >
              <CheckCircle2 className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981] shrink-0 mt-1" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}

      {section.note && (
        <div className="ms-0 sm:ms-13 rounded-2xl bg-[#F8F5FD] dark:bg-[#231A35] border border-[#E5DAF5] dark:border-[#362851] px-4 py-3 text-xs leading-relaxed text-[#4A3A6A] dark:text-[#D5CCE6] flex items-start gap-2">
          <Lightbulb className="w-4 h-4 text-[#B7912F] dark:text-[#E4C981] shrink-0 mt-0.5" />
          <span>{section.note}</span>
        </div>
      )}
    </section>
  );
}

export function AboutPage() {
  const { lang, navigate, t } = useApp();
  const isAr = lang === 'ar';

  const services: InfoSection[] = isAr
    ? [
        {
          icon: GraduationCap,
          title: 'دليل الجامعات والمحافظات',
          body: 'مرجع منظم يضم الجامعات الحكومية والخاصة والمعاهد والكليات موزعة حسب المحافظات السورية مع تفاصيل شاملة تساعد الطالب على الوصول إلى المعلومات الرسمية بسرعة.',
        },
        {
          icon: Tag,
          title: 'عروض وخصومات طلابية معتمدة',
          body: 'تخفيضات حقيقية ومراجعة لدى متاجر وشركاء يخدمون الطالب اليومي في الكتب والقرطاسية والتقنية والمطاعم والخدمات، مع إمكانية البحث وتصفح العروض القريبة منك.',
        },
        {
          icon: Bot,
          title: 'مساعد الدراسة الذكي',
          body: 'مساحة تعليمية تساعدك على تلخيص المحاضرات واستخراج الأفكار الرئيسة والمصطلحات المهمة وتحويل النصوص أو الصور أو ملفات PDF إلى اختبارات تفاعلية للمراجعة.',
        },
        {
          icon: Award,
          title: 'النقاط والمكافآت ورمز QR الخصم',
          body: 'تابع رصيد نقاطك وسجل حركاتك، وشارك رمز الإحالة الخاص بك مع زملائك، وأبرز رمز QR الخصم المخصص لحسابك لدى الشركاء المعتمدين بسهولة وخصوصية.',
        },
        {
          icon: MessageSquareWarning,
          title: 'دعم طلابي ومتابعة الشكاوى',
          body: 'قناة مباشرة لإرسال الملاحظات والاستفسارات والشكاوى مع رقم مرجعي واضح يتيح لك تتبع حالة كل طلب وقراءة الردود من داخل حسابك.',
        },
      ]
    : [
        {
          icon: GraduationCap,
          title: 'Universities & Governorates Directory',
          body: 'An organized reference covering public and private universities, institutes, and faculties across Syrian governorates to help students reach key details quickly.',
        },
        {
          icon: Tag,
          title: 'Verified Student Offers & Discounts',
          body: 'Reviewed discounts with partners serving everyday student needs across books, stationery, tech, dining, and services—with search and nearby browsing.',
        },
        {
          icon: Bot,
          title: 'Smart Study Assistant',
          body: 'A focused study workspace that summarizes lectures, extracts key ideas and glossaries, and converts text, images, or PDF documents into interactive review quizzes.',
        },
        {
          icon: Award,
          title: 'Points, Rewards & Discount QR',
          body: 'Track your points balance and activity history, share your referral code with classmates, and present your personal Discount QR to participating partners privately.',
        },
        {
          icon: MessageSquareWarning,
          title: 'Student Support & Complaint Tracking',
          body: 'A direct channel to submit feedback, inquiries, or complaints with a unique reference number so you can follow status updates and replies inside your account.',
        },
      ];

  const principles: InfoSection[] = isAr
    ? [
        {
          icon: BadgeCheck,
          title: 'الموثوقية قبل الكثرة',
          body: 'نراجع العروض والأخبار الجامعية والشركاء قبل نشرهم حتى لا يواجه الطالب محتوى مكرراً أو عروضاً غير فعّالة. ما تراه داخل المنصة مخصص ليخدمك بوضوح ومصداقية.',
        },
        {
          icon: ShieldCheck,
          title: 'خصوصية الطالب أولاً',
          body: 'محاضراتك وملخصاتك ونتائج اختباراتك ومفضلتك وشكاواك مرتبطة بحسابك فقط، ولا نعرض معلوماتك الشخصية للآخرين أو نستخدمها خارج نطاق تحسين تجربتك داخل التطبيق.',
        },
        {
          icon: Users,
          title: 'مبني خصيصاً للبيئة الجامعية',
          body: 'نراعي في تصميم طلاب برو احتياجات الطالب في سوريا من حيث وضوح الواجهة العربية، ودعم الوضع الليلي، وسهولة الوصول إلى المزايا المهمة من شاشة واحدة دون تعقيد.',
        },
      ]
    : [
        {
          icon: BadgeCheck,
          title: 'Trust Over Volume',
          body: 'Offers, university news, and partners are reviewed before appearing in the app so students do not encounter outdated or unverified promotions.',
        },
        {
          icon: ShieldCheck,
          title: 'Student Privacy First',
          body: 'Your lectures, summaries, quiz results, favorites, and support tickets stay isolated to your own account and are never exposed to other users.',
        },
        {
          icon: Users,
          title: 'Designed for University Life',
          body: 'TULLAB PRO is tailored for students with clear Arabic-first design, dark mode support, and fast access to essential tools without unnecessary clutter.',
        },
      ];

  return (
    <div className="space-y-6 animate-fade-up">
      <PageBackButton onClick={() => navigate('settings')} label={t.common.back} isAr={isAr} />

      <div className="tp-hero-wallpaper rounded-3xl p-7 sm:p-8 text-white flex flex-col sm:flex-row items-center gap-5 shadow-md">
        <BrandMark size={72} variant="gold" />
        <div className="text-center sm:text-start space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.14em] text-[#E4C981]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isAr ? 'حول طلاب برو' : t.brandEn}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold">{t.brand}</h1>
          <p className="text-sm text-white/85 max-w-2xl leading-loose">
            {isAr
              ? 'منصة طلابية سورية مستقلة تجمع كل ما يحتاجه الطالب الجامعي في مكان واحد: دليل الجامعات والمحافظات، والعروض والخصومات المعتمدة، ومساعد الدراسة الذكي، والاختبارات التفاعلية، ونظام النقاط والمكافآت، وخدمة متابعة الشكاوى.'
              : 'An independent Syrian student platform bringing everyday university essentials into one place: a universities and governorates directory, approved student discounts, a smart study assistant, interactive quizzes, points and rewards, and complaint tracking.'}
          </p>
        </div>
      </div>

      {/* Mission & Vision */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <h2 className="text-base font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
              {isAr ? 'رسالتنا' : 'Our Mission'}
            </h2>
          </div>
          <p className="text-sm leading-loose text-[#4E4364] dark:text-[#C5BCD9]">
            {isAr
              ? 'تمكين الطالب الجامعي من الدراسة بذكاء والتوفير في مصاريفه اليومية عبر أدوات رقمية واضحة وسهلة الاستخدام وشراكات موثوقة تلامس احتياجاته الفعلية خلال سنوات الدراسة.'
              : 'Empowering university students to study smarter and save on daily expenses through clear, reliable tools and meaningful partnerships tailored to campus life.'}
          </p>
        </div>

        <div className="bg-white dark:bg-[#191327] rounded-3xl p-6 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F3EEFB] dark:bg-[#2A1F42] text-[#4F2987] dark:text-[#E4C981] flex items-center justify-center shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <h2 className="text-base font-extrabold text-[#1A1328] dark:text-[#F4EFFB]">
              {isAr ? 'رؤيتنا' : 'Our Vision'}
            </h2>
          </div>
          <p className="text-sm leading-loose text-[#4E4364] dark:text-[#C5BCD9]">
            {isAr
              ? 'أن يكون طلاب برو الرفيق الرقمي الأول للطالب في سوريا، يجمع بين الفائدة الأكاديمية اليومية والوفورات الحقيقية وتجربة استخدام تحترم وقت الطالب وخصوصيته.'
              : 'To become the go-to student companion across Syria, uniting practical academic support, real-world savings, and a respectful, privacy-conscious experience.'}
          </p>
        </div>
      </div>

      {/* Platform Services */}
      <div className="space-y-3">
        <h2 className="text-base font-extrabold text-[#2E1750] dark:text-[#E4C981] px-1">
          {isAr ? 'ماذا يقدم لك طلاب برو؟' : 'What TULLAB PRO Offers'}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {services.map((service) => (
            <SectionCard key={service.title} section={service} />
          ))}
        </div>
      </div>

      {/* Core Principles */}
      <div className="space-y-3">
        <h2 className="text-base font-extrabold text-[#2E1750] dark:text-[#E4C981] px-1">
          {isAr ? 'مبادئنا وقيمنا' : 'Our Core Principles'}
        </h2>
        <div className="space-y-3">
          {principles.map((principle, idx) => (
            <SectionCard
              key={principle.title}
              section={principle}
              number={String(idx + 1).padStart(2, '0')}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PrivacyPage() {
  const { lang, navigate, t } = useApp();
  const isAr = lang === 'ar';

  const sections: InfoSection[] = isAr
    ? [
        {
          icon: UserCheck,
          title: 'البيانات التي نجمعها',
          body: 'نجمع فقط المعلومات الضرورية لتشغيل حسابك وتخصيص خدماتك الطلابية داخل التطبيق:',
          bullets: [
            'معلومات الحساب الأساسية: الاسم الكامل، البريد الإلكتروني، والصورة الشخصية إن اخترت رفعها.',
            'البيانات الجامعية الاختيارية أو المطلوبة للتخصيص: المحافظة، الجامعة، الكلية أو الاختصاص.',
            'نشاطك الشخصي داخل المنصة: قائمة المفضلة، المحاضرات والملخصات والاختبارات التي تنشئها، والشكاوى التي ترسلها.',
            'تفضيلات الاستخدام: لغة التطبيق، المظهر الفاتح أو الداكن، وإعدادات الإشعارات.',
          ],
        },
        {
          icon: Compass,
          title: 'كيف نستخدم هذه البيانات؟',
          body: 'تُستخدم بياناتك حصرياً لتقديم المزايا التي تطلبها وتحسين تجربتك كطالب، ولا نبيع بياناتك الشخصية لأي جهة إعلانية أو تجارية:',
          bullets: [
            'إنشاء حسابك والتحقق من ملكية البريد الإلكتروني لحماية عضويتك.',
            'عرض الأخبار والعروض والخدمات المناسبة لمحافظتك واهتماماتك.',
            'تشغيل مساعد الدراسة الذكي وحفظ ملخصاتك ونتائج اختباراتك لتعود إليها لاحقاً.',
            'معالجة الشكاوى والاستفسارات وإرسال إشعارات الحالة والردود المهمة.',
            'تفعيل نظام النقاط والمكافآت والإحالات وحمايته من الاستخدام المسيء.',
          ],
        },
        {
          icon: Lock,
          title: 'خصوصية حسابك وعزل بياناتك',
          body: 'صُمم التطبيق بحيث يمتلك كل طالب مساحة خاصة ومعزولة تماماً عن بقية المستخدمين. تبقى ملفاتك الدراسية، ونتائج اختباراتك، وقائمة مفضلتك، وتفاصيل شكاواك مرئية لك فقط من داخل حسابك المؤكد.',
          note: 'ننصحك بعدم مشاركة كلمة المرور الخاصة بك أو رمز الدخول الشخصي مع أي شخص للحفاظ على أمان حسابك.',
        },
        {
          icon: MapPin,
          title: 'استخدام الموقع الجغرافي لميزة «قريب مني»',
          body: 'لا يتتبع التطبيق موقعك في الخلفية إطلاقاً. يُطلب إذن الموقع الجغرافي فقط عند ضغطك على زر «قريب مني» وبعد موافقتك الصريحة داخل المتصفح أو الجهاز، ويُستخدم آنياً لترتيب العروض والشركاء المعتمدين حسب المسافة إليك.',
        },
        {
          icon: KeyRound,
          title: 'قفل التطبيق وحماية الجهاز',
          body: 'يتيح لك طلاب برو تفعيل رمز الدخول الشخصي والمصادقة البيومترية (البصمة أو التعرف على الوجه حسب دعم جهازك) لحماية حسابك عند ترك الهاتف أو العودة للتطبيق. يمكنك إدارة أو تغيير رمز الدخول في أي وقت من صفحة الإعدادات.',
        },
        {
          icon: QrCode,
          title: 'خصوصية رمز QR الخصم',
          body: 'عند فتح «QR الخصم» يظهر رمز تحقق خاص ومؤقت مرتبط بحسابك ولا يكشف بريدك الإلكتروني أو بياناتك الشخصية للمتاجر. يمكنك إعادة إصدار رمز جديد أو إلغاء الرمز الحالي فوراً من نفس النافذة في حال شككت بأنه ظهر لشخص آخر.',
          note: 'احتفظ برمز QR الخاص بك لنفسك ولا تشاركه على وسائل التواصل الاجتماعي لضمان سلامة الاستفادة من الخصومات.',
        },
        {
          icon: RefreshCw,
          title: 'تحديث بياناتك وحقوقك كمستخدم',
          body: 'لك الحق الكامل في الاطلاع على بيانات حسابك وتحديثها وإدارتها:',
          bullets: [
            'تغيير أو إزالة الصورة الشخصية مباشرة من بطاقة حسابك في الإعدادات.',
            'تعديل تفضيلات اللغة والمظهر والإشعارات في أي وقت.',
            'طلب المساعدة أو الاستفسار حول بياناتك الشخصية أو معالجة شكاواك عبر قسم الشكاوى والدعم داخل التطبيق.',
            'تسجيل الخروج في أي وقت لإنهاء جلستك على الجهاز الحالي.',
          ],
        },
        {
          icon: FileCheck2,
          title: 'التحديثات على سياسة الخصوصية',
          body: 'قد نقوم بتحديث سياسة الخصوصية عند إضافة مزايا جديدة أو تحسين معايير الحماية. عند إجراء تغييرات جوهرية سنعمل على توضيحها للمستخدمين، ويُعد استمرارك في استخدام التطبيق بعد التحديث موافقة على النسخة المحدّثة.',
        },
      ]
    : [
        {
          icon: UserCheck,
          title: 'Information We Collect',
          body: 'We collect only the information needed to operate your account and personalize your student experience:',
          bullets: [
            'Account basics: full name, email address, and an optional profile picture if you choose to upload one.',
            'Academic profile details: governorate, university, and faculty or major for relevant browsing.',
            'Your activity inside the app: favorites, lectures, summaries, quizzes you create, and support complaints you submit.',
            'Preferences: display language, light or dark theme, and notification toggle.',
          ],
        },
        {
          icon: Compass,
          title: 'How We Use Your Information',
          body: 'Your information is used solely to deliver the features you request and never sold to advertisers or brokers:',
          bullets: [
            'Creating your account and verifying email ownership to protect membership access.',
            'Showing relevant university updates, offers, and services tailored to your region.',
            'Powering the Smart Study Assistant and keeping your summaries and quiz history available when you return.',
            'Handling support requests and keeping you informed about replies and updates.',
            'Operating the points, rewards, and referral system fairly and preventing abuse.',
          ],
        },
        {
          icon: Lock,
          title: 'Account Privacy & Isolation',
          body: 'Every student account has its own private workspace. Your lectures, summaries, quiz results, favorites, and complaints are visible strictly to you when signed in with your verified account.',
          note: 'Never share your password or personal passcode with anyone to keep your account safe.',
        },
        {
          icon: MapPin,
          title: 'Location Permission for “Near Me”',
          body: 'TULLAB PRO does not track your location in the background. Location permission is requested only when you tap “Near Me” and grant explicit consent, solely to sort verified offers by distance.',
        },
        {
          icon: KeyRound,
          title: 'App Lock & Device Protection',
          body: 'You can protect access to your account on your device using a personal passcode and optional biometrics (fingerprint or face unlock when supported by your device). Manage these options anytime in Settings.',
        },
        {
          icon: QrCode,
          title: 'Discount QR Code Privacy',
          body: 'Your Discount QR uses a private verification token linked to your account without exposing your email address or personal details to partners. You can regenerate or revoke your active QR immediately from the QR window if needed.',
          note: 'Keep your QR code private and avoid posting screenshots publicly.',
        },
        {
          icon: RefreshCw,
          title: 'Your Controls & Rights',
          body: 'You stay in control of your account information and preferences:',
          bullets: [
            'Upload, update, or remove your profile picture directly from your account card in Settings.',
            'Switch language, theme, and notification settings at any time.',
            'Reach out through the Complaints & Support section for any privacy inquiry or account assistance.',
            'Sign out at any time to end your active session on the current device.',
          ],
        },
        {
          icon: FileCheck2,
          title: 'Changes to This Policy',
          body: 'We may update this Privacy Policy as new features are introduced or protections evolve. Material updates will be reflected clearly in this page, and continued use of the app indicates acceptance of the revised policy.',
        },
      ];

  return (
    <div className="space-y-6 animate-fade-up">
      <PageBackButton onClick={() => navigate('settings')} label={t.common.back} isAr={isAr} />

      <div className="tp-hero-wallpaper rounded-3xl p-6 sm:p-8 text-white space-y-2.5 shadow-md">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[#E4C981]">
          <Shield className="w-4 h-4" />
          <span>{isAr ? 'حماية بياناتك أولوية' : 'Your Privacy Matters'}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">{t.settings.privacy}</h1>
        <p className="text-sm text-white/85 max-w-2xl leading-loose">
          {isAr
            ? 'تشرح هذه السياسة بوضوح نوع البيانات التي نجمعها في تطبيق طلاب برو، وسبب جمعها، وكيف نحافظ على خصوصيتك وأمان حسابك ومحتواك الدراسي في جميع الأوقات.'
            : 'This policy explains clearly what information TULLAB PRO collects, why we use it, and how we protect your account and study content at all times.'}
        </p>
      </div>

      <div className="space-y-3.5">
        {sections.map((section, idx) => (
          <SectionCard
            key={section.title}
            section={section}
            number={String(idx + 1).padStart(2, '0')}
          />
        ))}
      </div>
    </div>
  );
}

export function TermsPage() {
  const { lang, navigate, t } = useApp();
  const isAr = lang === 'ar';

  const sections: InfoSection[] = isAr
    ? [
        {
          icon: Scale,
          title: 'قبول الشروط والأهلية',
          body: 'باستخدامك لتطبيق طلاب برو أو إنشاء حساب فيه، فإنك توافق على الالتزام بهذه الشروط والأحكام وبسياسة الخصوصية. يمكن للزوار تصفح الصفحات العامة، بينما تتطلب مزايا الأعضاء حساباً فعّالاً ومؤكداً.',
        },
        {
          icon: MailCheck,
          title: 'الحسابات وتأكيد البريد الإلكتروني',
          body: 'أنت مسؤول عن دقة البيانات التي تدخلها عند إنشاء حسابك وعن الحفاظ على سرية كلمة المرور ورمز الدخول الشخصي:',
          bullets: [
            'يتطلب الوصول إلى مساعد الدراسة الذكي، الاختبارات، النقاط والمكافآت، المفضلة، رمز QR الخصم، والشكاوى تأكيد البريد الإلكتروني.',
            'يُمنع استخدام حساب يعود لشخص آخر أو انتحال صفة طالب أو جهة جامعية أو شريك تجاري.',
            'نحتفظ بحق تعليق الحسابات التي يثبت استخدامها في أنشطة مخالفة أو مضللة أو مسيئة للمنصة أو للمستخدمين.',
          ],
        },
        {
          icon: ShieldCheck,
          title: 'الاستخدام المقبول والسلوك المسؤول',
          body: 'يجب استخدام طلاب برو لأغراضه التعليمية والطلابية المشروعة فقط، ويُحظر أي سلوك يضر بالمنصة أو بالمستخدمين:',
          bullets: [
            'عدم رفع محتوى مسيء أو مخالف للقانون أو ينتهك خصوصية الآخرين وحقوقهم.',
            'عدم محاولة تجاوز قيود الحماية أو التأثير على عمل التطبيق أو التلاعب برمز QR أو بنظام النقاط.',
            'الالتزام بأسلوب محترم ومهني عند إرسال الشكاوى أو الملاحظات.',
          ],
        },
        {
          icon: Tag,
          title: 'العروض والخصومات لدى الشركاء',
          body: 'يعرض طلاب برو العروض والخصومات المعتمدة بالتعاون مع الشركاء المشاركين. يخضع كل عرض للشروط الخاصة به مثل فترة الصلاحية، ونسبة الخصم، والفروع المشاركة، والحدود المذكورة في بطاقة العرض. تقع مسؤولية جودة المنتج أو الخدمة المقدّمة مباشرة على عاتق المتجر الشريك.',
          note: 'في حال واجهت أي مشكلة عند تطبيق عرض معتمد، يرجى توثيق التفاصيل وإرسالها عبر صفحة الشكاوى ليتم متابعتها.',
        },
        {
          icon: Award,
          title: 'النقاط والمكافآت ونظام الإحالات',
          body: 'تُمنح النقاط والمكافآت وفق الضوابط المعتمدة داخل المنصة ويتم التحقق منها بشكل آلي وعادل:',
          bullets: [
            'يُحظر إنشاء حسابات وهمية أو مكررة أو إحالة الحساب نفسه للاستفادة غير المشروعة من النقاط.',
            'يحق للإدارة مراجعة أو إلغاء أي نقاط يثبت الحصول عليها بطريقة مخالفة أو ناتجة عن تلاعب أو خطأ تقني.',
            'قد تخضع قواعد احتساب النقاط ومزايا الاستبدال للتحديث بما يضمن استدامة البرنامج وعدالته لجميع الطلاب.',
          ],
        },
        {
          icon: Bot,
          title: 'إخلاء مسؤولية مساعد الدراسة الذكي',
          body: 'يُقدم مساعد الدراسة الذكي ملخصات وأفكاراً رئيسية ومصطلحات وأسئلة تدريبية كأداة تعليمية مساعدة تهدف لتسهيل المراجعة وتنظيم الوقت. قد تختلف دقة المخرجات بحسب وضوح النص أو الملف المرفوع، لذا لا تغني هذه المخرجات عن المراجع الأكاديمية والمحاضرات الرسمية المعتمدة من جامعتك.',
          note: 'تحقّق دائماً من التواريخ والتعاريف والمعادلات العلمية الدقيقة في مصدرك الدراسي الرسمي قبل الامتحانات.',
        },
        {
          icon: FileText,
          title: 'الملكية الفكرية',
          body: 'جميع عناصر هوية طلاب برو، بما فيها الاسم والشعار والتصميم والنصوص والواجهات، مملوكة للمنصة ومحمية. لا يُسمح بنسخها أو إعادة نشرها أو استخدامها لأغراض تجارية دون إذن خطي مسبق. تبقى المحاضرات والملفات التي ترفعها ضمن مساحتك الخاصة مخصصة لاستخدامك الشخصي والتعليمي.',
        },
        {
          icon: MessageSquareWarning,
          title: 'الشكاوى والمراجعة',
          body: 'تُعالج الشكاوى الواردة عبر التطبيق بجدية وفق تسلسل الاستلام وطبيعة المشكلة. يرجى تقديم وصف واضح وصحيح حتى يتمكن الفريق من التحقق والرد بدقة، مع تجنب إرسال شكاوى كيدية أو مكررة.',
        },
        {
          icon: AlertTriangle,
          title: 'توافر الخدمة والتعديلات',
          body: 'نسعى لتوفير طلاب برو بأفضل استقرار وجودة ممكنة، إلا أن بعض المزايا قد تخضع للتحديث أو الصيانة المؤقتة عند الحاجة. نحتفظ بحق تعديل هذه الشروط أو تطوير مزايا المنصة من وقت لآخر، ويُعد استمرار استخدام التطبيق بعد نشر التعديلات قبولاً بها.',
        },
      ]
    : [
        {
          icon: Scale,
          title: 'Acceptance & Eligibility',
          body: 'By accessing or creating an account in TULLAB PRO, you agree to these Terms and Conditions and our Privacy Policy. Guests may browse public sections, while member features require an active, verified account.',
        },
        {
          icon: MailCheck,
          title: 'Accounts & Email Verification',
          body: 'You are responsible for providing accurate information and keeping your password and personal passcode confidential:',
          bullets: [
            'Email verification is required to unlock the Smart Study Assistant, quizzes, points and rewards, favorites, Discount QR, and complaints.',
            'You may not impersonate another student, university entity, or commercial partner.',
            'Accounts engaged in fraudulent, misleading, or abusive behavior may be restricted or suspended.',
          ],
        },
        {
          icon: ShieldCheck,
          title: 'Acceptable Use',
          body: 'TULLAB PRO is intended strictly for legitimate educational and student purposes:',
          bullets: [
            'Do not upload unlawful, harmful, or abusive content or violate others’ privacy.',
            'Do not attempt to bypass protections, disrupt app operation, or tamper with QR tokens or points.',
            'Maintain respectful, clear communication when submitting feedback or complaints.',
          ],
        },
        {
          icon: Tag,
          title: 'Partner Offers & Discounts',
          body: 'Offers displayed inside TULLAB PRO are reviewed in coordination with participating partners. Each discount is subject to its stated validity period, terms, and participating branches. Product and service quality remain the direct responsibility of the providing partner.',
          note: 'If you encounter an issue redeeming a verified offer, submit the details through the Complaints section for follow-up.',
        },
        {
          icon: Award,
          title: 'Points, Rewards & Referrals',
          body: 'Points and rewards are awarded according to the program rules and reviewed automatically for fairness:',
          bullets: [
            'Fake accounts, duplicate signups, and self-referrals are strictly prohibited.',
            'We may review or revoke points obtained through abuse, manipulation, or error.',
            'Reward rules may evolve over time to keep the program fair and sustainable for all students.',
          ],
        },
        {
          icon: Bot,
          title: 'Smart Study Assistant Disclaimer',
          body: 'The Smart Study Assistant provides summaries, key concepts, glossaries, and practice quizzes as a supplementary study aid. Accuracy depends on the clarity of the text or file you provide, so outputs do not replace official university lectures or textbooks.',
          note: 'Always double-check critical definitions, formulas, and dates against official course materials before exams.',
        },
        {
          icon: FileText,
          title: 'Intellectual Property',
          body: 'All TULLAB PRO branding, logos, design elements, and interface copy belong to the platform and may not be copied, redistributed, or used commercially without prior written permission. Personal lecture materials you upload remain for your own study use.',
        },
        {
          icon: MessageSquareWarning,
          title: 'Complaints & Moderation',
          body: 'Complaints submitted inside the app are reviewed in order of receipt and priority. Please include accurate, clear details to help our team investigate and respond promptly.',
        },
        {
          icon: AlertTriangle,
          title: 'Service Availability & Updates',
          body: 'We strive to keep TULLAB PRO reliable and up to date, though occasional maintenance or feature updates may occur. We may revise these Terms periodically, and continued use after updates signifies acceptance.',
        },
      ];

  return (
    <div className="space-y-6 animate-fade-up">
      <PageBackButton onClick={() => navigate('settings')} label={t.common.back} isAr={isAr} />

      <div className="tp-hero-wallpaper rounded-3xl p-6 sm:p-8 text-white space-y-2.5 shadow-md">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[#E4C981]">
          <FileText className="w-4 h-4" />
          <span>{isAr ? 'اتفاقية الاستخدام' : 'Usage Agreement'}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">{t.settings.terms}</h1>
        <p className="text-sm text-white/85 max-w-2xl leading-loose">
          {isAr
            ? 'تنظم هذه الشروط والأحكام استخدامك لتطبيق طلاب برو ومزاياه التعليمية والخصومات الطلابية ونظام النقاط والمكافآت، لضمان تجربة عادلة وآمنة ومفيدة للجميع.'
            : 'These Terms and Conditions govern your use of TULLAB PRO, including its study tools, student discounts, and rewards program, to keep the experience fair and safe for everyone.'}
        </p>
      </div>

      <div className="space-y-3.5">
        {sections.map((section, idx) => (
          <SectionCard
            key={section.title}
            section={section}
            number={String(idx + 1).padStart(2, '0')}
          />
        ))}
      </div>
    </div>
  );
}

export function UserGuidePage() {
  const { lang, navigate, t } = useApp();
  const isAr = lang === 'ar';

  const topics: InfoSection[] = isAr
    ? [
        {
          icon: Tag,
          title: 'تصفح العروض والتصنيفات',
          body: 'ابدأ من الصفحة الرئيسية للاطلاع على أحدث الأخبار والعروض المعتمدة، واستخدم أدوات البحث والتصنيف للوصول إلى الخصم الذي يناسبك خلال ثوانٍ.',
          bullets: [
            'استخدم شريط البحث لكتابة اسم متجر أو منتج أو خدمة للوصول مباشرة إلى العروض المطابقة.',
            'اضغط على زر «قريب مني» ووافق على إذن الموقع لترتيب العروض والشركاء الأقرب إلى مكانك الحالي.',
            'تصفح التصنيفات المنظمة للانتقال بسرعة بين المطاعم والمقاهي والكتب والقرطاسية والتقنية وغيرها.',
            'افتح بطاقة أي عرض لقراءة نسبة الخصم وشروط الاستفادة وساعات العمل والعنوان قبل التوجه إلى المتجر.',
            'احفظ العروض التي تهمك في «المفضلة» لتعود إليها بسهولة لاحقاً (يتطلب حساباً مؤكداً).',
          ],
          note: 'عند زيارة المتجر الشريك، افتح زر «QR الخصم» من بطاقة حسابك في الإعدادات أو من صفحة المكافآت لإتمام التحقق بسهولة.',
        },
        {
          icon: MailCheck,
          title: 'إنشاء حساب وتأكيد البريد الإلكتروني',
          body: 'يمكنك تصفح الدليل والعروض العامة كزائر بكل حرية، وعند إنشاء حساب وتأكيد بريدك الإلكتروني تُفتح أمامك جميع مزايا الأعضاء الكاملة.',
          bullets: [
            'افتح صفحة الإعدادات واضغط على «إنشاء حساب»، ثم أدخل اسمك الكامل وبريدك الإلكتروني وكلمة مرور قوية.',
            'إذا كان لديك رمز إحالة من زميلك يمكنك إدخاله للاستفادة من نظام الإحالات وفق الشروط المعتمدة.',
            'افتح صندوق الوارد في بريدك الإلكتروني واضغط على رابط التفعيل لتأكيد الحساب (تفقد مجلد الرسائل غير المرغوب فيها إذا لم تجده).',
            'بعد التأكيد يمكنك رفع صورتك الشخصية، وتفعيل قفل التطبيق والبصمة لحماية حسابك على جهازك.',
            'في أي وقت لاحق يمكنك تسجيل الدخول من زر «تسجيل الدخول» ومتابعة جميع بياناتك ومحتواك المحفوظ.',
          ],
          note: 'تأكد من كتابة بريدك الإلكتروني بشكل صحيح عند التسجيل حتى يصلك رابط التأكيد والإشعارات المهمة دون تأخير.',
        },
        {
          icon: Bot,
          title: 'استخدام مساعد الدراسة الذكي',
          body: 'مساعد الدراسة الذكي مصمم ليحوّل محاضراتك الطويلة إلى مادة مراجعة مركّزة وسهلة الفهم خلال دقائق.',
          bullets: [
            'اضغط على أيقونة المساعد في وسط الشريط السفلي للانتقال مباشرة إلى مساحة الدراسة.',
            'أدخل نص المحاضرة باللصق المباشر، أو ارفع ملف PDF، أو صورة واضحة لصفحات الدفتر أو السلايدات.',
            'اختر ما تحتاجه: ملخص منظم، قائمة بالأفكار الرئيسة، مسرد للمصطلحات المهمة، أو أسئلة اختبار تدريبية.',
            'راجع الملخصات المحفوظة في مساحتك الخاصة قبل الامتحان، وأضف ملاحظاتك لتسريع التحضير.',
            'عند رفع الصور، احرص على وضوح الإضاءة واستقامة التصوير للحصول على قراءة أدق للمحتوى.',
          ],
          note: 'استخدم مخرجات المساعد لتسريع الفهم والمراجعة، وقارن دائماً النقاط العلمية الدقيقة بمراجع جامعتك الرسمية.',
        },
        {
          icon: Award,
          title: 'الاختبارات وكسب النقاط',
          body: 'يساعدك نظام الاختبارات والمكافآت على تحويل مجهودك الدراسي وتفاعلك الإيجابي مع المنصة إلى تقدم واضح ورصيد نقاط متجدد.',
          bullets: [
            'ابدأ الاختبارات التفاعلية المستخرجة من محاضراتك لاختبار فهمك واكتشاف النقاط التي تحتاج مراجعة إضافية.',
            'اقرأ الإجابات التفسيرية بعد كل اختبار لتثبيت المعلومة وتفادي تكرار الأخطاء في الامتحان الحقيقي.',
            'افتح صفحة «النقاط والمكافآت» للاطلاع على رصيدك الحالي وإجمالي نقاط المشتريات والإحالات وسجل كل حركة.',
            'انسخ رمز الإحالة الخاص بك أو رابط المشاركة وأرسله لزملائك للاستفادة من نقاط الإحالة عند استيفاء الشروط.',
            'راجع سجل الحركات باستمرار للتأكد من إضافة نقاطك بشكل شفاف ومنظم.',
          ],
          note: 'لا تنشئ حسابات مكررة أو تستخدم رمزك الشخصي لإحالة نفسك؛ فجميع الإحالات تُراجع تلقائياً للحفاظ على عدالة البرنامج.',
        },
        {
          icon: MessageSquareWarning,
          title: 'تقديم الشكاوى ومتابعتها',
          body: 'إذا واجهتك مشكلة في عرض معتمد، أو خطأ في معلومات متجر، أو استفسار حول حسابك، تمنحك صفحة الشكاوى طريقة منظمة لإيصال صوتك ومتابعة الحل.',
          bullets: [
            'افتح صفحة «الشكاوى» من داخل حسابك المؤكد واختر نوع البلاغ أو القسم الأقرب لمشكلتك.',
            'اكتب وصفاً واضحاً يشمل اسم الجهة أو العرض وتاريخ الحادثة وما حدث بالضبط لتسريع التحقق.',
            'أرفق التفاصيل الإضافية المطلوبة إن وُجدت، ثم اضغط إرسال لتحصل فوراً على رقم مرجعي خاص بطلبك.',
            'ادخل إلى قائمة شكاواك في أي وقت باستخدام حسابك لمتابعة تغير الحالة وقراءة رد الفريق المختص.',
            'احتفظ بالرقم المرجعي للشكوى عند رغبتك في الإشارة إليها في أي مراسلة لاحقة.',
          ],
          note: 'كلما كان الوصف دقيقاً وموضوعياً وواضحاً، تمكّن الفريق من مراجعة طلبك والرد عليك بشكل أسرع.',
        },
      ]
    : [
        {
          icon: Tag,
          title: 'Browsing Offers and Categories',
          body: 'Start on the Home screen to check the latest updates and approved offers, then use search and categories to find the right discount in seconds.',
          bullets: [
            'Use the search bar to look up a partner name, product, or service directly.',
            'Tap “Near Me” and allow location access to sort approved offers by distance from where you are.',
            'Explore organized categories covering dining, cafés, books, stationery, tech, and daily student essentials.',
            'Open any offer card to check the discount rate, validity terms, working hours, and location before visiting.',
            'Save favorite offers to your Favorites list so you can revisit them quickly (requires a verified account).',
          ],
          note: 'When visiting a participating partner, open “Discount QR” from your profile card in Settings or from Rewards.',
        },
        {
          icon: MailCheck,
          title: 'Creating an Account and Verifying Email',
          body: 'You can browse public pages as a guest freely. Creating an account and confirming your email unlocks all member features.',
          bullets: [
            'Open Settings, tap “Create Account”, and enter your full name, email address, and a strong password.',
            'If a classmate shared a referral code with you, enter it to benefit under the referral rules.',
            'Open your email inbox and click the confirmation link (check spam/junk folders if you do not see it right away).',
            'Once verified, upload a profile picture and optionally enable App Lock and biometrics for device protection.',
            'Sign in anytime later to pick up right where you left off with all saved content intact.',
          ],
          note: 'Double-check your email spelling during signup so verification links and important updates arrive smoothly.',
        },
        {
          icon: Bot,
          title: 'Using the AI Study Assistant',
          body: 'The Smart Study Assistant helps turn lengthy lectures into focused, easy-to-review study notes in minutes.',
          bullets: [
            'Tap the assistant button in the center of the bottom bar to open your study workspace.',
            'Paste lecture text directly, upload a PDF file, or attach a clear photo of notes or slides.',
            'Choose what you need: structured summaries, key ideas, important glossaries, or interactive practice quizzes.',
            'Keep your saved summaries organized in your private space for fast revision before exams.',
            'When uploading photos, use good lighting and straight framing for cleaner text recognition.',
          ],
          note: 'Use generated notes to speed up studying, and always confirm exact academic facts against official course materials.',
        },
        {
          icon: Award,
          title: 'Taking Quizzes and Earning Points',
          body: 'Quizzes and rewards help turn consistent studying and sharing with classmates into measurable progress and points.',
          bullets: [
            'Complete interactive quizzes generated from your lectures to check comprehension and spot gaps early.',
            'Review the feedback after each quiz to reinforce core ideas before real exams.',
            'Open “Points & Rewards” to see your balance, purchase and referral totals, and full activity history.',
            'Copy your referral code or share link to invite classmates and earn points when qualifying conditions are met.',
            'Check your points history anytime for a transparent log of earned entries.',
          ],
          note: 'Avoid duplicate accounts or self-referrals—referral activity is checked automatically to keep rewards fair.',
        },
        {
          icon: MessageSquareWarning,
          title: 'Submitting and Tracking Complaints',
          body: 'If you run into an issue with an offer, listing details, or your account, the Complaints section lets you report it and follow progress clearly.',
          bullets: [
            'Open the Complaints page from your verified account and select the category that best fits your issue.',
            'Describe what happened clearly, including the partner or offer name and approximate date.',
            'Include any helpful context and submit to receive a unique reference number right away.',
            'Return to your complaints list anytime to check status updates and read team replies.',
            'Keep your reference number handy if you need to refer back to the same case.',
          ],
          note: 'Clear, specific descriptions help our team investigate and respond much faster.',
        },
      ];

  return (
    <div className="space-y-6 animate-fade-up">
      <PageBackButton onClick={() => navigate('settings')} label={t.common.back} isAr={isAr} />

      <div className="tp-hero-wallpaper rounded-3xl p-6 sm:p-8 text-white space-y-2.5 shadow-md">
        <div className="inline-flex items-center gap-2 text-xs font-bold text-[#E4C981]">
          <BookOpen className="w-4 h-4" />
          <span>{isAr ? 'ابدأ بسرعة واستفد لأقصى حد' : 'Get the Most Out of TULLAB PRO'}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold">{t.settings.userGuide}</h1>
        <p className="text-sm text-white/85 max-w-2xl leading-loose">
          {isAr
            ? 'دليل عملي خطوة بخطوة يشرح لك كيفية الاستفادة من جميع مزايا طلاب برو، من تصفح العروض وتفعيل الحساب وحتى استخدام مساعد الدراسة الذكي والاختبارات وتقديم الشكاوى.'
            : 'A practical step-by-step guide covering everything in TULLAB PRO, from finding discounts and verifying your account to using the study assistant, earning points, and tracking complaints.'}
        </p>
      </div>

      {/* Quick overview jump strip */}
      <div className="bg-white dark:bg-[#191327] rounded-3xl p-5 border border-[#E7E2F1] dark:border-[#2C2244] shadow-sm space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#4F2987] dark:text-[#E4C981]">
          <HelpCircle className="w-4 h-4" />
          <span>{isAr ? 'موضوعات هذا الدليل' : 'Topics in This Guide'}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {topics.map((topic, idx) => (
            <div
              key={topic.title}
              className="flex items-center gap-2.5 rounded-xl bg-[#F8F5FD] dark:bg-[#231A35] px-3 py-2 text-xs font-bold text-[#2E1750] dark:text-[#E9E2F5]"
            >
              <span className="w-5 h-5 rounded-full bg-[#4F2987] text-[#E4C981] text-[10px] font-extrabold inline-flex items-center justify-center shrink-0 tabular-nums">
                {idx + 1}
              </span>
              <span className="truncate">{topic.title}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {topics.map((topic, idx) => (
          <SectionCard
            key={topic.title}
            section={topic}
            number={String(idx + 1).padStart(2, '0')}
          />
        ))}
      </div>
    </div>
  );
}
