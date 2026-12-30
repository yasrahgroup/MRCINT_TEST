import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { SafeAdminUser } from '../../shared/types.ts';
import { apiRequest } from './api.ts';

export const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000;
const PING_THROTTLE_MS = 5 * 60 * 1000;

interface AuthContextValue {
  token: string | null;
  user: SafeAdminUser | null;
  expiresAt: string | null;
  isAuthenticated: boolean;
  previewMode: boolean;
  setPreviewMode: (enabled: boolean) => void;
  includeDrafts: boolean;
  setIncludeDrafts: (enabled: boolean) => void;
  activeAdminTab: string;
  setActiveAdminTab: (tab: string) => void;
  setSession: (payload: { token: string; user: SafeAdminUser; expiresAt?: string }) => void;
  clearSession: (reason?: string) => void;
  sessionExpiredNotice: string | null;
  clearSessionExpiredNotice: () => void;
  verifySession: () => Promise<boolean>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Strictly in-memory session state lifted above routes so SPA navigation preserves CMS auth
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SafeAdminUser | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [includeDrafts, setIncludeDrafts] = useState(true);
  const [activeAdminTab, setActiveAdminTab] = useState('dashboard');
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);

  const lastActivityMsRef = useRef<number>(Date.now());
  const lastPingMsRef = useRef<number>(0);

  const clearSession = useCallback((reason?: string) => {
    setToken(null);
    setUser(null);
    setExpiresAt(null);
    setPreviewMode(false);
    if (reason) {
      setSessionExpiredNotice(reason);
    }
  }, []);

  const setSession = useCallback((payload: { token: string; user: SafeAdminUser; expiresAt?: string }) => {
    const nowMs = Date.now();
    lastActivityMsRef.current = nowMs;
    lastPingMsRef.current = nowMs;
    setToken(payload.token);
    setUser(payload.user);
    setExpiresAt(payload.expiresAt || new Date(nowMs + INACTIVITY_TIMEOUT_MS).toISOString());
    setSessionExpiredNotice(null);
  }, []);

  const verifySession = useCallback(async () => {
    if (!token) return false;
    try {
      const res = await apiRequest<{ user: SafeAdminUser; expiresAt?: string }>('/api/auth/me', { token });
      setUser(res.user);
      if (res.expiresAt) {
        setExpiresAt(res.expiresAt);
      }
      lastPingMsRef.current = Date.now();
      return true;
    } catch {
      clearSession('Your session expired due to inactivity. Please sign in again.');
      return false;
    }
  }, [token, clearSession]);

  const logout = useCallback(async () => {
    const current = token;
    clearSession();
    if (current) {
      await apiRequest('/api/auth/logout', { method: 'POST', token: current }).catch(() => {});
    }
  }, [token, clearSession]);

  useEffect(() => {
    if (!token) return;

    const handleActivity = () => {
      const nowMs = Date.now();
      if (nowMs - lastActivityMsRef.current >= INACTIVITY_TIMEOUT_MS) {
        clearSession('Your session expired after 1 hour of inactivity. Please sign in again.');
        return;
      }
      lastActivityMsRef.current = nowMs;
      setExpiresAt(new Date(nowMs + INACTIVITY_TIMEOUT_MS).toISOString());

      if (nowMs - lastPingMsRef.current >= PING_THROTTLE_MS) {
        lastPingMsRef.current = nowMs;
        void apiRequest<{ expiresAt?: string }>('/api/auth/me', { token })
          .then((res) => {
            if (res.expiresAt) setExpiresAt(res.expiresAt);
          })
          .catch(() => {
            clearSession('Your session expired due to inactivity. Please sign in again.');
          });
      }
    };

    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'scroll', 'touchstart', 'pointerdown'];
    for (const evt of events) {
      window.addEventListener(evt, handleActivity, { passive: true });
    }

    const expiryCheck = window.setInterval(() => {
      if (Date.now() - lastActivityMsRef.current >= INACTIVITY_TIMEOUT_MS) {
        clearSession('Your session expired after 1 hour of inactivity. Please sign in again.');
      }
    }, 30 * 1000);

    return () => {
      for (const evt of events) {
        window.removeEventListener(evt, handleActivity);
      }
      window.clearInterval(expiryCheck);
    };
  }, [token, clearSession]);

  const clearSessionExpiredNotice = useCallback(() => setSessionExpiredNotice(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      expiresAt,
      isAuthenticated: Boolean(token && user),
      previewMode,
      setPreviewMode,
      includeDrafts,
      setIncludeDrafts,
      activeAdminTab,
      setActiveAdminTab,
      setSession,
      clearSession,
      sessionExpiredNotice,
      clearSessionExpiredNotice,
      verifySession,
      logout,
    }),
    [
      token,
      user,
      expiresAt,
      previewMode,
      includeDrafts,
      activeAdminTab,
      setSession,
      clearSession,
      sessionExpiredNotice,
      clearSessionExpiredNotice,
      verifySession,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
