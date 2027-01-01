import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, isBackendConfigured } from '../lib/supabase';
import { applyReferralCode, fetchFavoriteOfferIds } from '../services/dataService';
import {
  clearPendingReferralCode,
  getPendingReferralCode,
} from '../lib/referralAttribution';
import type { Profile } from '../types';

const HAS_ACCOUNT_KEY = 'tp-has-account';

function readHasAccountFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(HAS_ACCOUNT_KEY) === '1';
  } catch {
    return false;
  }
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  profileLoading: boolean;
  profileError: string | null;
  loading: boolean;
  isConfigured: boolean;
  isAuthenticated: boolean;
  isVerifiedMember: boolean;
  hasAccountHistory: boolean;
  markHasAccount: () => void;
  favoriteOfferIds: string[];
  refreshProfile: () => Promise<void>;
  refreshFavorites: () => Promise<void>;
  setFavoriteOfferIds: React.Dispatch<React.SetStateAction<string[]>>;
  signOut: () => Promise<void>;
  pendingVerificationEmail: string | null;
  setPendingVerificationEmail: (email: string | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [hasAccountHistory, setHasAccountHistory] = useState<boolean>(readHasAccountFlag);
  const [favoriteOfferIds, setFavoriteOfferIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(isBackendConfigured);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const profileRequestIdRef = useRef(0);
  const lastLoadedUserIdRef = useRef<string | null>(null);
  const referralAttemptedForUserRef = useRef<string | null>(null);

  const markHasAccount = useCallback(() => {
    setHasAccountHistory(true);
    try {
      window.localStorage.setItem(HAS_ACCOUNT_KEY, '1');
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }, []);

  const loadProfile = useCallback(async (userId: string) => {
    const requestId = ++profileRequestIdRef.current;
    if (!supabase) {
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    setProfileError(null);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!mountedRef.current || requestId !== profileRequestIdRef.current) return;
      if (error) {
        console.error('[auth] profile load failed:', error.message);
        setProfileError(error.message || 'PROFILE_LOAD_FAILED');
      } else if (data) {
        lastLoadedUserIdRef.current = userId;
        setProfile(data as Profile);
      } else {
        lastLoadedUserIdRef.current = null;
        setProfile(null);
        setProfileError('PROFILE_NOT_FOUND');
      }
    } catch (err) {
      if (!mountedRef.current || requestId !== profileRequestIdRef.current) return;
      console.error('[auth] profile load threw:', err);
      setProfileError(err instanceof Error ? err.message : 'PROFILE_LOAD_FAILED');
    } finally {
      if (mountedRef.current && requestId === profileRequestIdRef.current) {
        setProfileLoading(false);
      }
    }
  }, []);

  const refreshFavorites = useCallback(async () => {
    if (!session?.user?.id || !session.user.email_confirmed_at) {
      setFavoriteOfferIds([]);
      return;
    }
    const ids = await fetchFavoriteOfferIds(session.user.id);
    if (mountedRef.current) {
      setFavoriteOfferIds(ids);
    }
  }, [session?.user?.id, session?.user?.email_confirmed_at]);

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) return;
    await loadProfile(session.user.id);
  }, [session?.user?.id, loadProfile]);

  useEffect(() => {
    mountedRef.current = true;
    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!mountedRef.current) return;
      setSession(data.session);
      if (data.session?.user?.id) {
        markHasAccount();
        void loadProfile(data.session.user.id);
      }
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mountedRef.current) return;
      setSession(nextSession);
      if (nextSession?.user?.id) {
        markHasAccount();
        // Avoid redundant profile reloads and loading flicker on routine token refreshes
        if (event === 'TOKEN_REFRESHED' && lastLoadedUserIdRef.current === nextSession.user.id) {
          return;
        }
        void loadProfile(nextSession.user.id);
      } else {
        profileRequestIdRef.current += 1;
        lastLoadedUserIdRef.current = null;
        setProfile(null);
        setProfileError(null);
        setProfileLoading(false);
        setFavoriteOfferIds([]);
      }
    });

    return () => {
      mountedRef.current = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile, markHasAccount]);

  useEffect(() => {
    if (session?.user?.id && session.user.email_confirmed_at) {
      refreshFavorites();
    } else {
      setFavoriteOfferIds([]);
    }
  }, [session?.user?.id, session?.user?.email_confirmed_at, refreshFavorites]);

  // Complete pending referral link attribution strictly after the referred student
  // creates an account and finishes their first confirmed login (never on click/download).
  useEffect(() => {
    const userId = session?.user?.id;
    const isConfirmed = Boolean(session?.user?.email_confirmed_at);
    if (!userId || !isConfirmed || !profile || profile.id !== userId) return;
    if (referralAttemptedForUserRef.current === userId) return;

    const pendingCode = getPendingReferralCode();
    if (!pendingCode) return;

    // Already referred or self-referral: clear stored code without unnecessary RPC call
    if (profile.referred_by) {
      referralAttemptedForUserRef.current = userId;
      clearPendingReferralCode();
      return;
    }
    if (profile.referral_code && profile.referral_code.trim().toUpperCase() === pendingCode) {
      referralAttemptedForUserRef.current = userId;
      clearPendingReferralCode();
      return;
    }

    referralAttemptedForUserRef.current = userId;
    void applyReferralCode(pendingCode)
      .then((res) => {
        if (
          res.ok ||
          res.reason === 'already_referred' ||
          res.reason === 'self_referral' ||
          res.reason === 'invalid_code'
        ) {
          clearPendingReferralCode();
        }
        if (res.ok && (res.reward_points ?? 0) > 0 && mountedRef.current) {
          void loadProfile(userId);
        }
      })
      .catch(() => {
        // Transient error: allow retry on next verified session load
        referralAttemptedForUserRef.current = null;
      });
  }, [session?.user?.id, session?.user?.email_confirmed_at, profile, loadProfile]);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setProfile(null);
    setProfileError(null);
    setProfileLoading(false);
    setFavoriteOfferIds([]);
    setPendingVerificationEmail(null);
    referralAttemptedForUserRef.current = null;
  }, []);

  const user = session?.user ?? null;
  const isAuthenticated = Boolean(user);
  const isVerifiedMember = Boolean(user && user.email_confirmed_at);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        profileLoading,
        profileError,
        loading,
        isConfigured: isBackendConfigured,
        isAuthenticated,
        isVerifiedMember,
        hasAccountHistory,
        markHasAccount,
        favoriteOfferIds,
        refreshProfile,
        refreshFavorites,
        setFavoriteOfferIds,
        signOut,
        pendingVerificationEmail,
        setPendingVerificationEmail,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
