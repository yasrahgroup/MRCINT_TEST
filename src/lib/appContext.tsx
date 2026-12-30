import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PublicBootstrapPayload, QuoteCartItem, ThemeSettings } from '../../shared/types.ts';
import { apiRequest } from './api.ts';

const QUOTE_STORAGE_KEY = 'mrc_quote_list_v1';

interface AppContextValue {
  bootstrap: PublicBootstrapPayload | null;
  loading: boolean;
  error: string | null;
  refreshBootstrap: () => Promise<void>;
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

function applyThemeToDocument(theme: ThemeSettings) {
  const root = document.documentElement;
  root.style.setProperty('--color-ivory', theme.ivoryBg);
  root.style.setProperty('--color-ivory-warm', theme.ivoryWarmBg);
  root.style.setProperty('--color-beige', theme.sandBg);
  root.style.setProperty('--color-gold', theme.champagneGold);
  root.style.setProperty('--color-navy', theme.primaryRed);
  root.style.setProperty('--color-navy-hover', theme.primaryRedHover);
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
  const [bootstrap, setBootstrap] = useState<PublicBootstrapPayload | null>(null);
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

  const refreshBootstrap = useCallback(async () => {
    try {
      setError(null);
      const data = await apiRequest<PublicBootstrapPayload>('/api/public/bootstrap');
      setBootstrap(data);
    } catch (err) {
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
