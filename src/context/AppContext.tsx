import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import type {
  DirectoryBusinessCategory,
  Faculty,
  Governorate,
  Language,
  OfferCategory,
  RouteId,
  ThemeMode,
  University,
} from '../types';
import { getCopy } from '../i18n/translations';
import { fetchReferenceData } from '../services/dataService';
import { hasInitialAuthCallback } from '../lib/authCallback';
import { SYRIAN_GOVERNORATES, SYRIAN_UNIVERSITIES, DEFAULT_FACULTIES } from '../data/syriaReference';
import { useAuth } from './AuthContext';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export interface OffersNavIntent {
  category?: OfferCategory | 'all';
  focusSearch?: boolean;
  triggerNearMe?: boolean;
  fromHomeCategory?: boolean;
  selectedOfferId?: string;
  searchQuery?: string;
}

export interface DirectoryNavIntent {
  category?: DirectoryBusinessCategory | 'all';
  searchQuery?: string;
  selectedListingId?: string;
}

export interface UniversitiesNavIntent {
  governorateId?: string | 'all';
  searchQuery?: string;
}

const PROTECTED_ROUTES = new Set<RouteId>([
  'favorites',
  'study',
  'quizzes',
  'rewards',
  'complaints',
  'profile',
]);

interface AppContextValue {
  route: RouteId;
  navigate: (next: RouteId, options?: { bypassGate?: boolean }) => void;
  openOffers: (intent?: OffersNavIntent) => void;
  offersIntent: OffersNavIntent | null;
  clearOffersIntent: () => void;
  openDirectory: (intent?: DirectoryNavIntent) => void;
  directoryIntent: DirectoryNavIntent | null;
  clearDirectoryIntent: () => void;
  openUniversities: (intent?: UniversitiesNavIntent) => void;
  universitiesIntent: UniversitiesNavIntent | null;
  clearUniversitiesIntent: () => void;
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => void;
  t: ReturnType<typeof getCopy>;
  guestGateOpen: boolean;
  openGuestGate: () => void;
  closeGuestGate: () => void;
  requireMember: (action: () => void) => boolean;
  toast: ToastMessage | null;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
  dismissToast: () => void;
  governorates: Governorate[];
  universities: University[];
  faculties: Faculty[];
  selectedQuizId: string | null;
  setSelectedQuizId: (id: string | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isVerifiedMember } = useAuth();

  const [route, setRoute] = useState<RouteId>(() =>
    hasInitialAuthCallback() ? 'auth-callback' : 'splash'
  );
  const [offersIntent, setOffersIntent] = useState<OffersNavIntent | null>(null);
  const [directoryIntent, setDirectoryIntent] = useState<DirectoryNavIntent | null>(null);
  const [universitiesIntent, setUniversitiesIntent] = useState<UniversitiesNavIntent | null>(null);
  const [lang, setLangState] = useState<Language>(() => {
    if (typeof window === 'undefined') return 'ar';
    try {
      const saved = window.localStorage.getItem('tp-lang');
      return saved === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('tp-theme') : null;
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [notificationsEnabled, setNotificationsEnabledState] = useState<boolean>(() => {
    const saved =
      typeof window !== 'undefined' ? window.localStorage.getItem('tp-notifications-enabled') : null;
    return saved !== '0';
  });
  const [guestGateOpen, setGuestGateOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [governorates, setGovernorates] = useState<Governorate[]>(SYRIAN_GOVERNORATES);
  const [universities, setUniversities] = useState<University[]>(SYRIAN_UNIVERSITIES);
  const [faculties, setFaculties] = useState<Faculty[]>(DEFAULT_FACULTIES);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem('tp-lang', lang);
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }, [lang]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    window.localStorage.setItem('tp-theme', theme);
  }, [theme]);

  const setNotificationsEnabled = useCallback((enabled: boolean) => {
    setNotificationsEnabledState(enabled);
    window.localStorage.setItem('tp-notifications-enabled', enabled ? '1' : '0');
  }, []);

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    fetchReferenceData().then((data) => {
      if (!active) return;
      setGovernorates(data.governorates);
      setUniversities(data.universities);
      setFaculties(data.faculties);
    });
    return () => {
      active = false;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    const id = Date.now();
    setToast({ id, text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 4500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);
  const openGuestGate = useCallback(() => setGuestGateOpen(true), []);
  const closeGuestGate = useCallback(() => setGuestGateOpen(false), []);

  const navigate = useCallback(
    (next: RouteId, options?: { bypassGate?: boolean }) => {
      if (!options?.bypassGate && PROTECTED_ROUTES.has(next)) {
        if (!isAuthenticated) {
          setGuestGateOpen(true);
          return;
        }
        if (!isVerifiedMember) {
          setRoute('verify-email');
          return;
        }
      }
      setRoute(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [isAuthenticated, isVerifiedMember]
  );

  const openOffers = useCallback((intent?: OffersNavIntent) => {
    setOffersIntent(intent ?? { category: 'all' });
    setRoute('offers');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearOffersIntent = useCallback(() => {
    setOffersIntent(null);
  }, []);

  const openDirectory = useCallback((intent?: DirectoryNavIntent) => {
    setDirectoryIntent(intent ?? { category: 'all' });
    setRoute('directory');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearDirectoryIntent = useCallback(() => {
    setDirectoryIntent(null);
  }, []);

  const openUniversities = useCallback((intent?: UniversitiesNavIntent) => {
    setUniversitiesIntent(intent ?? { governorateId: 'all' });
    setRoute('universities');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearUniversitiesIntent = useCallback(() => {
    setUniversitiesIntent(null);
  }, []);

  const requireMember = useCallback(
    (action: () => void): boolean => {
      if (!isAuthenticated) {
        setGuestGateOpen(true);
        return false;
      }
      if (!isVerifiedMember) {
        setRoute('verify-email');
        return false;
      }
      action();
      return true;
    },
    [isAuthenticated, isVerifiedMember]
  );

  const t = useMemo(() => getCopy(lang), [lang]);

  const contextValue = useMemo<AppContextValue>(
    () => ({
      route,
      navigate,
      openOffers,
      offersIntent,
      clearOffersIntent,
      openDirectory,
      directoryIntent,
      clearDirectoryIntent,
      openUniversities,
      universitiesIntent,
      clearUniversitiesIntent,
      lang,
      setLang: setLangState,
      theme,
      setTheme: setThemeState,
      notificationsEnabled,
      setNotificationsEnabled,
      t,
      guestGateOpen,
      openGuestGate,
      closeGuestGate,
      requireMember,
      toast,
      showToast,
      dismissToast,
      governorates,
      universities,
      faculties,
      selectedQuizId,
      setSelectedQuizId,
    }),
    [
      route,
      navigate,
      openOffers,
      offersIntent,
      clearOffersIntent,
      openDirectory,
      directoryIntent,
      clearDirectoryIntent,
      openUniversities,
      universitiesIntent,
      clearUniversitiesIntent,
      lang,
      theme,
      notificationsEnabled,
      setNotificationsEnabled,
      t,
      guestGateOpen,
      openGuestGate,
      closeGuestGate,
      requireMember,
      toast,
      showToast,
      dismissToast,
      governorates,
      universities,
      faculties,
      selectedQuizId,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
