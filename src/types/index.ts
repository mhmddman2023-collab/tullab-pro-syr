export type Language = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark';

export type UserRole = 'student' | 'moderator' | 'admin' | 'super_admin';

export type OfferCategory =
  | 'restaurants'
  | 'cafes'
  | 'bookstores'
  | 'stationery'
  | 'institutes'
  | 'services'
  | 'hotels';

export type DirectoryBusinessCategory = OfferCategory | 'universities' | 'stores';
export type DirectoryCategory = DirectoryBusinessCategory;

export type NewsCategory =
  | 'universities'
  | 'announcements'
  | 'education'
  | 'scholarships'
  | 'important'
  | 'app_updates';

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export type ComplaintStatus = 'submitted' | 'in_review' | 'resolved' | 'closed';

export type NotificationType =
  | 'personal'
  | 'general'
  | 'offer'
  | 'news'
  | 'reward'
  | 'complaint'
  | 'advertisement'
  | 'ad'
  | 'purchase';

export type PointTxType =
  | 'quiz_reward'
  | 'referral_bonus'
  | 'purchase_reward'
  | 'campaign_bonus'
  | 'redemption'
  | 'admin_adjustment';

export type RouteId =
  | 'splash'
  | 'welcome'
  | 'home'
  | 'offers'
  | 'directory'
  | 'category-stores'
  | 'category-restaurants'
  | 'category-cafes'
  | 'category-hotels'
  | 'category-stationery'
  | 'category-bookstores'
  | 'category-institutes'
  | 'category-services'
  | 'favorites'
  | 'news'
  | 'universities'
  | 'study'
  | 'quizzes'
  | 'rewards'
  | 'notifications'
  | 'complaints'
  | 'profile'
  | 'settings'
  | 'about'
  | 'guide'
  | 'privacy'
  | 'terms'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'verify-email'
  | 'auth-callback';

export interface Governorate {
  id: string;
  code: string;
  name_ar: string;
  name_en: string;
  sort_order: number;
}

export interface University {
  id: string;
  governorate_id: string | null;
  code: string;
  name_ar: string;
  name_en: string;
  institution_type: 'public_university' | 'virtual_university' | 'higher_institute' | 'private_university' | 'other';
  is_virtual: boolean;
  image_url?: string | null;
  location_url?: string | null;
  website_url?: string | null;
  sort_order: number;
}

export interface Faculty {
  id: string;
  university_id: string;
  name_ar: string;
  name_en: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  governorate_id: string | null;
  university_id: string | null;
  custom_university: string | null;
  faculty_id: string | null;
  major: string | null;
  role: UserRole;
  points_balance: number;
  referral_code: string;
  tullab_pro_id?: string | null;
  referred_by: string | null;
  is_verified: boolean;
  preferred_lang: Language;
  tutorial_completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DirectorySocialLinks {
  instagram?: string;
  facebook?: string;
  telegram?: string;
  tiktok?: string;
}

export interface DirectoryOfferRef {
  id: string;
  business_id: string;
  title_ar: string;
  title_en: string | null;
  discount_label: string;
  category: OfferCategory;
  status: string;
  ends_at: string | null;
}

export type BusinessOpeningHours = import('../lib/openingHours').BusinessOpeningHours;

export interface Business {
  id: string;
  name_ar: string;
  name_en: string | null;
  category: DirectoryBusinessCategory;
  governorate_id: string | null;
  address_ar: string | null;
  address_en: string | null;
  phone: string | null;
  logo_url: string | null;
  cover_image_url?: string | null;
  description_ar?: string | null;
  description_en?: string | null;
  maps_url?: string | null;
  whatsapp_url?: string | null;
  website_url?: string | null;
  social_links?: DirectorySocialLinks | null;
  opening_hours?: BusinessOpeningHours | string | null;
  display_order?: number;
  featured_offer_id?: string | null;
  latitude: number | null;
  longitude: number | null;
  is_verified: boolean;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface DirectoryListing extends Business {
  governorate?: Governorate | null;
  linkedOffers?: DirectoryOfferRef[];
}

export interface Offer {
  id: string;
  business_id: string;
  governorate_id: string | null;
  category: OfferCategory;
  title_ar: string;
  title_en: string | null;
  description_ar: string;
  description_en: string | null;
  discount_label: string;
  how_to_redeem_ar: string;
  how_to_redeem_en: string | null;
  address_ar: string | null;
  image_url: string | null;
  is_featured: boolean;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  business?: Business | null;
  governorate?: Governorate | null;
  distanceKm?: number | null;
}

export interface NewsItem {
  id: string;
  title_ar: string;
  title_en: string | null;
  summary_ar: string | null;
  summary_en: string | null;
  content_ar: string;
  content_en: string | null;
  category: NewsCategory;
  cover_image_url: string | null;
  university_id: string | null;
  governorate_id: string | null;
  is_published: boolean;
  is_featured: boolean;
  published_at: string | null;
  created_at: string;
}

export interface StudySection {
  heading: string;
  summary: string;
}

export interface DifficultConcept {
  concept: string;
  explanation: string;
}

export interface GlossaryItem {
  term: string;
  definition: string;
}

export interface PracticeQuestion {
  question: string;
  answer: string;
}

export interface GeneratedQuizQuestion {
  question_text: string;
  options: string[];
  correct_option_index: number;
  explanation: string;
}

export interface StudySummaryResult {
  lecture_title?: string;
  subject_info?: string;
  executive_summary: string;
  key_ideas: string[];
  sections: StudySection[];
  difficult_concepts: DifficultConcept[];
  glossary: GlossaryItem[];
  study_tips: string[];
  practice_questions: PracticeQuestion[];
}

export interface StudyAnalysisResult extends StudySummaryResult {
  quiz_questions: GeneratedQuizQuestion[];
}

export interface LectureRecord {
  id: string;
  user_id: string;
  title: string;
  language: string;
  source_type: string;
  custom_subject: string | null;
  created_at: string;
  summaries?: Array<{
    id: string;
    executive_summary: string;
    key_ideas: string[];
    sections: StudySection[];
    difficult_concepts: DifficultConcept[];
    glossary: GlossaryItem[];
    study_tips: string[];
    practice_questions: PracticeQuestion[];
  }>;
}

export interface QuizRecord {
  id: string;
  user_id: string;
  lecture_id: string | null;
  title: string;
  difficulty: DifficultyLevel;
  question_count: number;
  created_at: string;
}

export interface QuizQuestionRecord {
  id: string;
  quiz_id: string;
  question_text: string;
  options: string[];
  correct_option_index: number;
  explanation: string | null;
  difficulty: DifficultyLevel;
  sort_order: number;
}

export interface QuizAttemptRecord {
  id: string;
  quiz_id: string;
  user_id: string;
  score: number;
  total_questions: number;
  points_awarded: number;
  completed_at: string;
  quiz?: { title: string; difficulty: DifficultyLevel } | null;
}

export interface PointsTransaction {
  id: string;
  user_id: string;
  tx_type: PointTxType;
  amount: number;
  description_ar: string;
  description_en: string | null;
  reference_type?: string | null;
  reference_id?: string | null;
  merchant_name?: string | null;
  invoice_reference?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

export interface ReferralRecord {
  id: string;
  referrer_id: string;
  referred_id: string;
  status: 'pending' | 'verified' | 'rewarded' | 'rejected';
  reward_points: number;
  created_at: string;
  rewarded_at: string | null;
}

export interface NotificationRecord {
  id: string;
  user_id: string | null;
  notification_type: NotificationType;
  title_ar: string;
  title_en: string | null;
  body_ar: string;
  body_en: string | null;
  action_route: string | null;
  business_id?: string | null;
  offer_id?: string | null;
  university_id?: string | null;
  destination_type?: string | null;
  destination_id?: string | null;
  target_type?: string | null;
  target_id?: string | null;
  category?: string | null;
  maps_url?: string | null;
  location_url?: string | null;
  metadata?: Record<string, unknown> | null;
  data?: Record<string, unknown> | null;
  is_read: boolean;
  created_at: string;
}

export interface ComplaintRecord {
  id: string;
  reference_number: string;
  user_id: string | null;
  full_name: string;
  governorate_id: string | null;
  contact_phone: string;
  category: string;
  title: string;
  details: string;
  attachment_urls: string[];
  status: ComplaintStatus;
  admin_response: string | null;
  resolved_at: string | null;
  created_at: string;
}
