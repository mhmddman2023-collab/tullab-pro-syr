/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AuthProvider } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/AppShell';
import { GuestGateSheet } from './components/GuestGateSheet';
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
  const { route } = useApp();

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

  return <AppShell>{page}</AppShell>;
}

export default function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <AppRouter />
        <GuestGateSheet />
        <ToastBanner />
      </AppProvider>
    </AuthProvider>
  );
}
