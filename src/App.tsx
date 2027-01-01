/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AuthProvider } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { AppLockProvider } from './context/AppLockContext';
import { AppLockGate } from './components/AppLockGate';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GuestGateSheet } from './components/GuestGateSheet';
import { OnboardingTutorial } from './components/OnboardingTutorial';
import { ToastBanner } from './components/ToastBanner';
import { SplashPage } from './pages/SplashPage';
import { WelcomePage } from './pages/WelcomePage';
import {
  EmailCallbackPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  VerifyEmailPage,
} from './pages/AuthPages';
import { HomePage } from './pages/HomePage';
import { OffersPage } from './pages/OffersPage';
import { StudentDirectoryPage } from './pages/StudentDirectoryPage';
import { CategoryDirectoryPage } from './pages/CategoryDirectoryPage';
import { FavoritesPage } from './pages/FavoritesPage';
import { NewsPage } from './pages/NewsPage';
import { UniversitiesPage } from './pages/UniversitiesPage';
import { StudyAssistantPage } from './pages/StudyAssistantPage';
import { QuizzesPage } from './pages/QuizzesPage';
import { RewardsPage } from './pages/RewardsPage';
import { ComplaintsPage } from './pages/ComplaintsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { AboutPage, PrivacyPage, TermsPage, UserGuidePage } from './pages/StaticInfoPages';

function AppRouter() {
  const { route, lang, navigate } = useApp();

  if (route === 'splash') return <SplashPage />;
  if (route === 'welcome') return <WelcomePage />;
  if (route === 'login') return <LoginPage />;
  if (route === 'register') return <RegisterPage />;
  if (route === 'forgot-password') return <ForgotPasswordPage />;
  if (route === 'verify-email') return <VerifyEmailPage />;
  if (route === 'auth-callback') return <EmailCallbackPage />;

  let page;
  switch (route) {
    case 'offers':
      page = <OffersPage />;
      break;
    case 'directory':
      page = <StudentDirectoryPage />;
      break;
    case 'category-stores':
      page = <CategoryDirectoryPage key="category-stores" category="stores" backRoute="home" />;
      break;
    case 'category-restaurants':
      page = <CategoryDirectoryPage key="category-restaurants" category="restaurants" backRoute="home" />;
      break;
    case 'category-cafes':
      page = <CategoryDirectoryPage key="category-cafes" category="cafes" backRoute="home" />;
      break;
    case 'category-hotels':
      page = <CategoryDirectoryPage key="category-hotels" category="hotels" backRoute="home" />;
      break;
    case 'category-stationery':
      page = <CategoryDirectoryPage key="category-stationery" category="stationery" backRoute="directory" />;
      break;
    case 'category-bookstores':
      page = <CategoryDirectoryPage key="category-bookstores" category="bookstores" backRoute="directory" />;
      break;
    case 'category-institutes':
      page = <CategoryDirectoryPage key="category-institutes" category="institutes" backRoute="directory" />;
      break;
    case 'category-services':
      page = <CategoryDirectoryPage key="category-services" category="services" backRoute="directory" />;
      break;
    case 'favorites':
      page = <FavoritesPage />;
      break;
    case 'news':
      page = <NewsPage />;
      break;
    case 'universities':
      page = <UniversitiesPage />;
      break;
    case 'study':
      page = <StudyAssistantPage />;
      break;
    case 'quizzes':
      page = <QuizzesPage />;
      break;
    case 'rewards':
      page = <RewardsPage />;
      break;
    case 'complaints':
      page = <ComplaintsPage />;
      break;
    case 'notifications':
      page = <NotificationsPage />;
      break;
    case 'profile':
      page = <ProfilePage />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
    case 'about':
      page = <AboutPage />;
      break;
    case 'guide':
      page = <UserGuidePage />;
      break;
    case 'privacy':
      page = <PrivacyPage />;
      break;
    case 'terms':
      page = <TermsPage />;
      break;
    case 'home':
    default:
      page = <HomePage />;
      break;
  }

  return (
    <AppShell>
      <ErrorBoundary lang={lang} resetKey={route} onGoHome={() => navigate('home')}>
        {page}
      </ErrorBoundary>
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppProvider>
          <AppLockProvider>
            <AppLockGate>
              <AppRouter />
              <GuestGateSheet />
              <OnboardingTutorial />
            </AppLockGate>
            <ToastBanner />
          </AppLockProvider>
        </AppProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
