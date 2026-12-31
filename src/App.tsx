import React, { useEffect } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { InstantChatWidget } from './components/InstantChatWidget.tsx';
import { PreviewReturnBar } from './components/PreviewReturnBar.tsx';
import { QuoteDrawer } from './components/QuoteDrawer.tsx';
import { SeoManager } from './components/SeoManager.tsx';
import { AppProvider, useApp } from './lib/appContext.tsx';
import { resolveSiteUiCopy } from '../shared/defaults.ts';
import { AuthProvider, useAuth } from './lib/authContext.tsx';
import { AdminPage } from './pages/admin/AdminPage.tsx';
import { ConfirmationPage } from './pages/ConfirmationPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { LegalPage } from './pages/LegalPage.tsx';
import { LetsTalkPage } from './pages/LetsTalkPage.tsx';
import { NotFoundPage } from './pages/NotFoundPage.tsx';
import { ProductDetailPage } from './pages/ProductDetailPage.tsx';
import { ProductsPage } from './pages/ProductsPage.tsx';
import { QuoteListPage } from './pages/QuoteListPage.tsx';
import { RequestQuotePage } from './pages/RequestQuotePage.tsx';
import { ResetPasswordPage } from './pages/ResetPasswordPage.tsx';
import { ServicesPage } from './pages/ServicesPage.tsx';

const ScrollManager: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
};

const ToastBanner: React.FC = () => {
  const { toastMessage } = useApp();
  return (
    <AnimatePresence>
      {toastMessage && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.22 }}
          className="fixed bottom-24 right-5 z-50 max-w-sm px-5 py-3.5 rounded-[4px] bg-[var(--color-ink-solid)] text-white text-sm font-medium shadow-[0_14px_34px_rgb(var(--color-ink-rgb) / 0.22)] border-t-2 border-[var(--color-gold)]"
        >
          {toastMessage}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const { bootstrap } = useApp();

  if (bootstrap?.settings.maintenanceMode) {
    const commonCopy = resolveSiteUiCopy(bootstrap.settings.uiCopy).common;
    return (
      <div className="min-h-screen flex flex-col bg-transparent">
        <Header />
        <main className="flex-1 flex items-center justify-center px-4 py-24">
          <div className="max-w-[560px] mx-auto text-center">
            <h1 className="font-display text-[clamp(2rem,4vw,3rem)] text-[var(--color-ink)] font-medium">
              {commonCopy.maintenanceTitle}
            </h1>
            <p className="mt-4 text-[1rem] leading-relaxed text-[var(--color-text-secondary)]">
              {commonCopy.maintenanceBody}
            </p>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-transparent">
      <Header />
      <motion.div
        key={pathname}
        initial={{ opacity: 0.35, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
        className="flex-1"
      >
        {children}
      </motion.div>
      <Footer />
      <QuoteDrawer />
      <InstantChatWidget />
      <PreviewReturnBar />
    </div>
  );
};

const PreviewDataSync: React.FC = () => {
  const { token, isAuthenticated, includeDrafts } = useAuth();
  const { refreshBootstrap } = useApp();

  useEffect(() => {
    void refreshBootstrap(token, isAuthenticated && includeDrafts);
  }, [token, isAuthenticated, includeDrafts, refreshBootstrap]);

  return null;
};

const AppShell: React.FC = () => {
  const { bootstrap } = useApp();
  const reducedMotion = bootstrap?.theme.animationsEnabled === false ? 'always' : 'user';

  return (
    <MotionConfig reducedMotion={reducedMotion}>
      <BrowserRouter>
        <ScrollManager />
        <SeoManager />
        <PreviewDataSync />
        <Routes>
          {/* Separate Administrative CMS Portal */}
          <Route path="/admin/reset-password" element={<ResetPasswordPage />} />
          <Route path="/admin/*" element={<AdminPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Public Corporate Website & B2B E-Commerce Routes */}
          <Route path="/" element={<PublicLayout><HomePage /></PublicLayout>} />
          <Route path="/products" element={<PublicLayout><ProductsPage /></PublicLayout>} />
          <Route path="/products/category/:categorySlug" element={<PublicLayout><ProductsPage /></PublicLayout>} />
          <Route path="/products/:productSlug" element={<PublicLayout><ProductDetailPage /></PublicLayout>} />
          <Route path="/services" element={<PublicLayout><ServicesPage /></PublicLayout>} />
          <Route path="/services/:serviceSlug" element={<PublicLayout><ServicesPage /></PublicLayout>} />
          <Route path="/lets-talk" element={<PublicLayout><LetsTalkPage /></PublicLayout>} />
          <Route path="/quote-list" element={<PublicLayout><QuoteListPage /></PublicLayout>} />
          <Route path="/request-quote" element={<PublicLayout><RequestQuotePage /></PublicLayout>} />
          <Route path="/confirmation" element={<PublicLayout><ConfirmationPage /></PublicLayout>} />
          <Route path="/privacy-policy" element={<PublicLayout><LegalPage slug="privacy-policy" /></PublicLayout>} />
          <Route path="/terms-and-conditions" element={<PublicLayout><LegalPage slug="terms-and-conditions" /></PublicLayout>} />
          <Route path="/pages/:slug" element={<PublicLayout><LegalPage /></PublicLayout>} />
          <Route path="/:slug" element={<PublicLayout><LegalPage /></PublicLayout>} />
          <Route path="*" element={<PublicLayout><NotFoundPage /></PublicLayout>} />
        </Routes>
        <ToastBanner />
      </BrowserRouter>
    </MotionConfig>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </AppProvider>
  );
}
