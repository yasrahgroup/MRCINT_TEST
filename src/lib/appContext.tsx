import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PublicBootstrapPayload, QuoteCartItem, ThemeSettings } from '../../shared/types.ts';
import { apiRequest, isBackendUnavailable } from './api.ts';
import { getStaticBootstrapPayload } from './staticPublicData.ts';

const QUOTE_STORAGE_KEY = 'mrc_quote_list_v1';

interface AppContextValue {
  bootstrap: PublicBootstrapPayload | null;
  loading: boolean;
  error: string | null;
  refreshBootstrap: (authToken?: string | null, includeDrafts?: boolean) => Promise<void>;
  quoteItems: QuoteCartItem[];
  quoteCount: number;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  addToQuote: (item: Omit<QuoteCartItem, 'key'>) => void;
  updateQuoteQuantity: (key: string, quantity: number) => void;
  removeFromQuote: (key: string) => void;
  clearQuote: () => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  applyThemePreview: (theme: ThemeSettings | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function isDarkColorMode(theme: ThemeSettings): boolean {
  return theme.colorMode === 'dark';
}

function applyThemeToDocument(theme: ThemeSettings) {
  const root = document.documentElement;
  const dark = isDarkColorMode(theme);
  root.setAttribute('data-theme', dark ? 'dark' : 'light');

  if (dark) {
    root.style.setProperty('--color-ivory', '#0F1722');
    root.style.setProperty('--color-ivory-warm', '#16202E');
    root.style.setProperty('--color-beige', '#1C2838');
    root.style.setProperty('--color-bg', '#0F1722');
    root.style.setProperty('--color-surface', '#16202E');
    root.style.setProperty('--color-surface-alt', '#1C2838');
    root.style.setProperty('--color-border', '#2A394D');
    root.style.setProperty('--color-charcoal', '#EEF3F8');
    root.style.setProperty('--color-ink', '#EEF3F8');
    root.style.setProperty('--color-text-secondary', '#B8C4D4');
    root.style.setProperty('--color-text-muted', '#8B9BB0');
    root.style.setProperty('--color-navy-tint', 'rgba(26, 67, 120, 0.28)');
    root.style.setProperty('--color-footer-bg', '#131C29');
  } else {
    root.style.setProperty('--color-ivory', theme.ivoryBg);
    root.style.setProperty('--color-ivory-warm', theme.ivoryWarmBg);
    root.style.setProperty('--color-beige', theme.sandBg);
    root.style.setProperty('--color-bg', theme.ivoryBg);
    root.style.setProperty('--color-surface', theme.ivoryWarmBg);
    root.style.setProperty('--color-surface-alt', theme.sandBg);
    root.style.setProperty('--color-border', '#DCE3EC');
    root.style.setProperty('--color-charcoal', '#182230');
    root.style.setProperty('--color-ink', '#182230');
    root.style.setProperty('--color-text-secondary', '#4B5868');
    root.style.setProperty('--color-text-muted', '#657283');
    root.style.setProperty('--color-navy-tint', '#EDF2F8');
    root.style.setProperty('--color-footer-bg', theme.footerBg || theme.sandBg);
  }

  root.style.setProperty('--color-gold', theme.champagneGold);
  root.style.setProperty('--color-navy', theme.primaryRed);
  root.style.setProperty('--color-navy-hover', theme.primaryRedHover);
  root.style.setProperty('--color-navy-pressed', theme.primaryRedPressed);
  root.style.setProperty('--btn-radius', `${theme.buttonRadiusPx}px`);
  root.style.setProperty('--font-display', `"${theme.headingFont}", Georgia, Cambria, serif`);
  root.style.setProperty('--font-body', `"${theme.bodyFont}", system-ui, sans-serif`);
}

function loadQuoteFromStorage(): QuoteCartItem[] {
  try {
    const raw = window.localStorage.getItem(QUOTE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i) =>
        i &&
        typeof i.key === 'string' &&
        typeof i.productId === 'string' &&
        typeof i.quantity === 'number' &&
        Number.isInteger(i.quantity) &&
        i.quantity >= 1
    );
  } catch {
    return [];
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [bootstrap, setBootstrap] = useState<PublicBootstrapPayload | null>(() =>
    getStaticBootstrapPayload()
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quoteItems, setQuoteItems] = useState<QuoteCartItem[]>(() => loadQuoteFromStorage());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [previewTheme, setPreviewTheme] = useState<ThemeSettings | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    try {
      window.localStorage.setItem(QUOTE_STORAGE_KEY, JSON.stringify(quoteItems));
    } catch {
      // ignore storage quota failures
    }
  }, [quoteItems]);

  const refreshBootstrap = useCallback(async (authToken?: string | null, includeDrafts?: boolean) => {
    try {
      setError(null);
      const endpoint = authToken && includeDrafts ? '/api/admin/preview/bootstrap' : '/api/public/bootstrap';
      const data = await apiRequest<PublicBootstrapPayload>(endpoint, authToken && includeDrafts ? { token: authToken } : undefined);
      setBootstrap(data);
    } catch (err) {
      if (authToken && includeDrafts) {
        try {
          const fallback = await apiRequest<PublicBootstrapPayload>('/api/public/bootstrap');
          setBootstrap(fallback);
          return;
        } catch (fallbackErr) {
          if (isBackendUnavailable(fallbackErr)) {
            setBootstrap(getStaticBootstrapPayload());
            return;
          }
        }
      }
      if (isBackendUnavailable(err)) {
        setBootstrap(getStaticBootstrapPayload());
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to load website content.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshBootstrap();
  }, [refreshBootstrap]);

  useEffect(() => {
    const active = previewTheme || bootstrap?.theme;
    if (active) {
      applyThemeToDocument(active);
    }
  }, [bootstrap?.theme, previewTheme]);

  const addToQuote = useCallback(
    (incoming: Omit<QuoteCartItem, 'key'>) => {
      const qty = Math.max(1, Math.floor(Number(incoming.quantity) || 1));
      const key = `${incoming.productId}::${incoming.variantId || 'default'}`;
      setQuoteItems((prev) => {
        const idx = prev.findIndex((item) => item.key === key);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + qty };
          return updated;
        }
        return [...prev, { ...incoming, key, quantity: qty }];
      });
      showToast(`Added ${incoming.productName} to your quote list.`);
    },
    [showToast]
  );

  const updateQuoteQuantity = useCallback((key: string, quantity: number) => {
    const clean = Math.floor(Number(quantity));
    if (!Number.isFinite(clean) || clean < 1) return;
    setQuoteItems((prev) => prev.map((item) => (item.key === key ? { ...item, quantity: clean } : item)));
  }, []);

  const removeFromQuote = useCallback((key: string) => {
    setQuoteItems((prev) => prev.filter((item) => item.key !== key));
  }, []);

  const clearQuote = useCallback(() => {
    setQuoteItems([]);
  }, []);

  const quoteCount = useMemo(() => quoteItems.reduce((sum, item) => sum + item.quantity, 0), [quoteItems]);

  const value = useMemo<AppContextValue>(
    () => ({
      bootstrap,
      loading,
      error,
      refreshBootstrap,
      quoteItems,
      quoteCount,
      drawerOpen,
      setDrawerOpen,
      addToQuote,
      updateQuoteQuantity,
      removeFromQuote,
      clearQuote,
      toastMessage,
      showToast,
      applyThemePreview: setPreviewTheme,
    }),
    [
      bootstrap,
      loading,
      error,
      refreshBootstrap,
      quoteItems,
      quoteCount,
      drawerOpen,
      addToQuote,
      updateQuoteQuantity,
      removeFromQuote,
      clearQuote,
      toastMessage,
      showToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
