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
import {
  clearReferenceDataCache,
  fetchReferenceData,
  fetchUnreadNotificationCount,
} from '../services/dataService';
import { supabase } from '../lib/supabase';
import { hasInitialAuthCallback } from '../lib/authCallback';
import { captureReferralFromUrl } from '../lib/referralAttribution';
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
  referenceDataError: boolean;
  referenceDataLoading: boolean;
  refreshReferenceData: () => Promise<void>;
  selectedQuizId: string | null;
  setSelectedQuizId: (id: string | null) => void;
  unreadNotificationsCount: number;
  refreshUnreadNotifications: () => Promise<void>;
  decrementUnreadNotifications: () => void;
  tutorialManualOpen: boolean;
  startTutorial: () => void;
  closeManualTutorial: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isVerifiedMember } = useAuth();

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
    if (typeof window === 'undefined') return 'light';
    try {
      const saved = window.localStorage.getItem('tp-theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [notificationsEnabled, setNotificationsEnabledState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('tp-notifications-enabled');
      return saved !== '0';
    } catch {
      return true;
    }
  });
  const [guestGateOpen, setGuestGateOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [governorates, setGovernorates] = useState<Governorate[]>(SYRIAN_GOVERNORATES);
  const [universities, setUniversities] = useState<University[]>(SYRIAN_UNIVERSITIES);
  const [faculties, setFaculties] = useState<Faculty[]>(DEFAULT_FACULTIES);
  const [referenceDataError, setReferenceDataError] = useState(false);
  const [referenceDataLoading, setReferenceDataLoading] = useState(false);
  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(0);
  const [tutorialManualOpen, setTutorialManualOpen] = useState<boolean>(false);
  const unreadRequestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    captureReferralFromUrl();
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    // Keep physical layout fixed so buttons, bottom navigation, and cards never shift or mirror on language switch
    document.documentElement.dir = 'rtl';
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
    try {
      window.localStorage.setItem('tp-theme', theme);
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }, [theme]);

  const setNotificationsEnabled = useCallback((enabled: boolean) => {
    setNotificationsEnabledState(enabled);
    try {
      window.localStorage.setItem('tp-notifications-enabled', enabled ? '1' : '0');
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }, []);

  const toastTimerRef = useRef<number | null>(null);

  const refRequestIdRef = useRef(0);

  const loadReferenceData = useCallback(async (opts?: { forceRefresh?: boolean; silent?: boolean }) => {
    const requestId = ++refRequestIdRef.current;
    if (!opts?.silent && mountedRef.current) {
      setReferenceDataLoading(true);
    }
    try {
      const data = await fetchReferenceData({ forceRefresh: opts?.forceRefresh });
      if (!mountedRef.current || requestId !== refRequestIdRef.current) return;
      if (!data.hasError) {
        setGovernorates(data.governorates);
        setUniversities(data.universities);
        setFaculties(data.faculties);
      }
      setReferenceDataError(Boolean(data.hasError));
    } finally {
      if (mountedRef.current && !opts?.silent && requestId === refRequestIdRef.current) {
        setReferenceDataLoading(false);
      }
    }
  }, []);

  const refreshReferenceData = useCallback(async () => {
    clearReferenceDataCache();
    await loadReferenceData({ forceRefresh: true });
  }, [loadReferenceData]);

  useEffect(() => {
    void loadReferenceData();
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [loadReferenceData]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;

    let debounceTimer: number | null = null;
    const handleChange = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        clearReferenceDataCache();
        void loadReferenceData({ forceRefresh: true, silent: true });
      }, 250);
    };

    const channel = client
      .channel('reference-data-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'governorates' }, handleChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'universities' }, handleChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'faculties' }, handleChange)
      .subscribe();

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      void client.removeChannel(channel);
    };
  }, [loadReferenceData]);

  // Owner-only live unread notification count synchronized with Supabase DB & Realtime
  const activeVerifiedUserId = isAuthenticated && isVerifiedMember ? user?.id ?? null : null;

  const refreshUnreadNotifications = useCallback(async () => {
    const requestId = ++unreadRequestIdRef.current;
    if (!activeVerifiedUserId) {
      if (mountedRef.current) setUnreadNotificationsCount(0);
      return;
    }
    const count = await fetchUnreadNotificationCount(activeVerifiedUserId);
    if (mountedRef.current && requestId === unreadRequestIdRef.current) {
      setUnreadNotificationsCount(count);
    }
  }, [activeVerifiedUserId]);

  const decrementUnreadNotifications = useCallback(() => {
    setUnreadNotificationsCount((prev) => (prev > 0 ? prev - 1 : 0));
  }, []);

  useEffect(() => {
    if (!activeVerifiedUserId) {
      unreadRequestIdRef.current += 1;
      setUnreadNotificationsCount(0);
      return;
    }

    void refreshUnreadNotifications();

    const client = supabase;
    if (!client) return;

    let debounceTimer: number | null = null;
    const scheduleSync = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        void refreshUnreadNotifications();
      }, 200);
    };

    const channel = client
      .channel(`unread-notifications-${activeVerifiedUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${activeVerifiedUserId}`,
        },
        scheduleSync
      )
      .subscribe();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshUnreadNotifications();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void client.removeChannel(channel);
    };
  }, [activeVerifiedUserId, refreshUnreadNotifications]);

  const startTutorial = useCallback(() => {
    if (!isAuthenticated || !isVerifiedMember) {
      setGuestGateOpen(true);
      return;
    }
    setRoute('home');
    setTutorialManualOpen(true);
  }, [isAuthenticated, isVerifiedMember]);

  const closeManualTutorial = useCallback(() => {
    setTutorialManualOpen(false);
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
    const cat = intent?.category;
    if (cat === 'universities') {
      setUniversitiesIntent({ searchQuery: intent?.searchQuery });
      setRoute('universities');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const dedicatedRouteMap: Partial<Record<DirectoryBusinessCategory, RouteId>> = {
      stores: 'category-stores',
      restaurants: 'category-restaurants',
      cafes: 'category-cafes',
      hotels: 'category-hotels',
      stationery: 'category-stationery',
      bookstores: 'category-bookstores',
      institutes: 'category-institutes',
      services: 'category-services',
    };
    const targetRoute = cat && cat !== 'all' ? dedicatedRouteMap[cat] : undefined;
    setDirectoryIntent(intent ?? { category: 'all' });
    setRoute(targetRoute ?? 'directory');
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
      referenceDataError,
      referenceDataLoading,
      refreshReferenceData,
      selectedQuizId,
      setSelectedQuizId,
      unreadNotificationsCount,
      refreshUnreadNotifications,
      decrementUnreadNotifications,
      tutorialManualOpen,
      startTutorial,
      closeManualTutorial,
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
      referenceDataError,
      referenceDataLoading,
      refreshReferenceData,
      selectedQuizId,
      unreadNotificationsCount,
      refreshUnreadNotifications,
      decrementUnreadNotifications,
      tutorialManualOpen,
      startTutorial,
      closeManualTutorial,
    ]
  );

  return <AppContext.Provider value={contextValue}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
