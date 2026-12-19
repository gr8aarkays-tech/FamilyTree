import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { AuthUser } from '../types';
import * as legacyAuth from '../services/auth';
import {
  isFirebaseConfigured,
  subscribeToFirebaseAuth,
  getCurrentFirebaseUser,
  signInWithGoogle as fbSignInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  resetPassword,
  signOutFirebase,
} from '../services/firebaseAuth';

interface AuthContextValue {
  user: AuthUser | null;
  /** True when any auth backend (GIS or Firebase) is configured */
  configured: boolean;
  /** True when Firebase Auth is available */
  firebaseConfigured: boolean;
  signIn: () => Promise<void>;                // legacy GIS Google sign-in
  signInWithGoogle: () => Promise<void>;      // Firebase Google sign-in
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (email: string, password: string, name: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const firebaseCfg = isFirebaseConfigured();

  // Prefer Firebase user when configured, fall back to legacy GIS session
  const [user, setUser] = useState<AuthUser | null>(() =>
    firebaseCfg ? getCurrentFirebaseUser() : legacyAuth.getCurrentUser()
  );

  useEffect(() => {
    let unsub: () => void;
    if (firebaseCfg) {
      unsub = subscribeToFirebaseAuth(setUser);
    } else {
      unsub = legacyAuth.subscribeToAuth(setUser);
    }

    // Inactivity timeout: auto-signout after 30 minutes of idle time
    let timeoutId: number | undefined;
    const INACTIVITY_LIMIT_MS = 30 * 60 * 1000;

    const resetInactivityTimer = () => {
      if (timeoutId) window.clearTimeout(timeoutId);
      if (user) {
        timeoutId = window.setTimeout(() => {
          if (firebaseCfg) {
            signOutFirebase();
          } else {
            legacyAuth.signOut();
          }
        }, INACTIVITY_LIMIT_MS);
      }
    };

    const activityEvents = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    activityEvents.forEach(evt => window.addEventListener(evt, resetInactivityTimer, { passive: true }));
    resetInactivityTimer();

    return () => {
      unsub();
      if (timeoutId) window.clearTimeout(timeoutId);
      activityEvents.forEach(evt => window.removeEventListener(evt, resetInactivityTimer));
    };
  }, [firebaseCfg, user]);

  // ── sign-in helpers ──────────────────────────────────────────────────────

  /** Legacy GIS popup (used when VITE_GOOGLE_CLIENT_ID is set but not Firebase) */
  const signIn = useCallback(async () => {
    await legacyAuth.signIn();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await fbSignInWithGoogle();
  }, []);

  const signInEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmail(email, password);
  }, []);

  const registerEmail = useCallback(async (email: string, password: string, name: string) => {
    await registerWithEmail(email, password, name);
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    await resetPassword(email);
  }, []);

  const signOut = useCallback(() => {
    if (firebaseCfg) {
      signOutFirebase();
    } else {
      legacyAuth.signOut();
    }
  }, [firebaseCfg]);

  return (
    <AuthContext.Provider value={{
      user,
      configured: legacyAuth.isAuthConfigured() || firebaseCfg,
      firebaseConfigured: firebaseCfg,
      signIn,
      signInWithGoogle,
      signInEmail,
      registerEmail,
      sendPasswordReset,
      signOut,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
