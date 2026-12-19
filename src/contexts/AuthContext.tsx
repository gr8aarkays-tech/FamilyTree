import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { AuthUser } from '../types';
import * as auth from '../services/auth';

interface AuthContextValue {
  user: AuthUser | null;
  signIn: () => Promise<void>;
  signOut: () => void;
  configured: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => auth.getCurrentUser());

  // Keep in sync with the module-level session (also updated on sign-out, etc.)
  useEffect(() => auth.subscribeToAuth(setUser), []);

  const signIn = useCallback(async () => {
    await auth.signIn();
  }, []);

  const signOut = useCallback(() => {
    auth.signOut();
  }, []);

  return (
    <AuthContext.Provider value={{ user, signIn, signOut, configured: auth.isAuthConfigured() }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
