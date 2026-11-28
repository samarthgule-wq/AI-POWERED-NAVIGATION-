import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { PublicUser, UserPreferences } from '../types';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import { useAccessibility } from './AccessibilityContext';

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<PublicUser>;
  register: (email: string, password: string, fullName: string) => Promise<PublicUser>;
  logout: () => void;
  updatePreferences: (
    prefs: Partial<UserPreferences> & { fullName?: string; onboarded?: boolean }
  ) => Promise<PublicUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const { replacePreferences, setPreferencesLocal, resetPreferences } = useAccessibility();
  const queryClient = useQueryClient();

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    api.auth
      .me()
      .then(({ user: loaded }) => {
        setUser(loaded);
        replacePreferences(loaded.preferences);
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
        resetPreferences();
      })
      .finally(() => setLoading(false));
  }, [replacePreferences, resetPreferences]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { user: loggedUser, token } = await api.auth.login({ email, password });
      queryClient.clear();
      setStoredToken(token);
      setUser(loggedUser);
      replacePreferences(loggedUser.preferences);
      return loggedUser;
    },
    [replacePreferences, queryClient]
  );

  const register = useCallback(
    async (email: string, password: string, fullName: string) => {
      const { user: newUser, token } = await api.auth.register({
        email,
        password,
        fullName,
      });
      queryClient.clear();
      setStoredToken(token);
      setUser(newUser);
      replacePreferences(newUser.preferences);
      return newUser;
    },
    [replacePreferences, queryClient]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    resetPreferences();
    queryClient.clear();
    try {
      localStorage.removeItem('naviguide_active_route');
    } catch {
      // ignore
    }
  }, [resetPreferences, queryClient]);

  const updatePreferences = useCallback(
    async (
      prefs: Partial<UserPreferences> & { fullName?: string; onboarded?: boolean }
    ) => {
      setPreferencesLocal(prefs);
      if (!getStoredToken()) {
        throw new Error('Sign in to save preferences to your account.');
      }
      const { user: updated } = await api.auth.updatePreferences(prefs);
      setUser(updated);
      replacePreferences(updated.preferences);
      return updated;
    },
    [replacePreferences, setPreferencesLocal]
  );

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout, updatePreferences }}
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
