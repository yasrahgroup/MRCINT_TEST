import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  FileText,
  FolderTree,
  History,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  MessageSquare,
  Navigation,
  Package,
  Palette,
  Settings,
  Sparkles,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import type { SafeAdminUser } from '../../../shared/types.ts';
import { BrandMark } from '../../components/BrandMark.tsx';
import { ApiError, apiRequest, isBackendUnavailable } from '../../lib/api.ts';
import { useApp } from '../../lib/appContext.tsx';
import { useAuth } from '../../lib/authContext.tsx';
import { CatalogueManager } from './CatalogueManager.tsx';
import { ContentManager } from './ContentManager.tsx';
import { DashboardView } from './DashboardView.tsx';
import { SalesManager } from './SalesManager.tsx';
import { SiteContentManager } from './SiteContentManager.tsx';
import { SystemManager } from './SystemManager.tsx';

type AdminTab =
  | 'dashboard'
  | 'pages'
  | 'site-content'
  | 'banners'
  | 'categories'
  | 'products'
  | 'services'
  | 'enquiries'
  | 'quotations'
  | 'media'
  | 'navigation'
  | 'quick-connect'
  | 'theme'
  | 'email'
  | 'users'
  | 'settings'
  | 'audit';

export const AdminPage: React.FC = () => {
  const { refreshBootstrap, showToast } = useApp();
  const {
    token,
    user,
    expiresAt,
    setSession,
    logout,
    activeAdminTab,
    setActiveAdminTab,
    setPreviewMode,
    includeDrafts,
    sessionExpiredNotice,
    clearSessionExpiredNotice,
    verifySession,
  } = useAuth();

  const [needsSetup, setNeedsSetup] = useState(false);
  const [adminUnavailable, setAdminUnavailable] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'login' | 'forgot'>('login');

  const [setupName, setSetupName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [searchParams] = useSearchParams();
  const resetToken = searchParams.get('token') || '';
  const isResetRoute = Boolean(resetToken);

  const [showChangePassword, setShowChangePassword] = useState(false);
  const [changeCurrentPassword, setChangeCurrentPassword] = useState('');
  const [changeNewPassword, setChangeNewPassword] = useState('');
  const [changeConfirmPassword, setChangeConfirmPassword] = useState('');
  const [submittingPasswordChange, setSubmittingPasswordChange] = useState(false);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const activeTab = (activeAdminTab || 'dashboard') as AdminTab;
  const setActiveTab = (tab: AdminTab) => setActiveAdminTab(tab);

  useEffect(() => {
    document.title = 'CMS Administration';
    setPreviewMode(false);
    let mounted = true;

    const init = async () => {
      try {
        if (token) {
          await verifySession();
          if (mounted) setNeedsSetup(false);
        } else {
          const res = await apiRequest<{ needsSetup: boolean }>('/api/auth/status');
          if (mounted) setNeedsSetup(res.needsSetup);
        }
      } catch (err) {
        if (mounted) {
          setNeedsSetup(false);
          if ((err instanceof ApiError && err.status === 404) || isBackendUnavailable(err)) {
            setAdminUnavailable(true);
          }
        }
      } finally {
        if (mounted) setCheckingAuth(false);
      }
    };

    void init();
    return () => {
      mounted = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    clearSessionExpiredNotice();
    setSubmittingAuth(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeAdminUser; expiresAt?: string }>('/api/auth/setup', {
        method: 'POST',
        body: { name: setupName, email: setupEmail, password: setupPassword },
      });
      setSession({ token: res.token, user: res.user, expiresAt: res.expiresAt });
      setNeedsSetup(false);
      showToast('Super Admin account created and signed in.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete setup.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    clearSessionExpiredNotice();
    setSubmittingAuth(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeAdminUser; expiresAt?: string }>('/api/auth/login', {
        method: 'POST',
        body: { email: loginEmail, password: loginPassword },
      });
      setSession({ token: res.token, user: res.user, expiresAt: res.expiresAt });
      setLoginPassword('');
      setShowLoginPassword(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    clearSessionExpiredNotice();
    setSubmittingAuth(true);
    try {
      const res = await apiRequest<{ ok: boolean; message?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: forgotEmail },
      });
      setAuthNotice(res.message || 'If an account exists for that email, a password reset link has been sent.');
      setAuthMode('login');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (changeNewPassword !== changeConfirmPassword) {
      setAuthError('New passwords do not match.');
      return;
    }
    setSubmittingPasswordChange(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeAdminUser; expiresAt?: string }>('/api/auth/change-password', {
        method: 'POST',
        token,
        body: { currentPassword: changeCurrentPassword, newPassword: changeNewPassword },
      });
      setSession({ token: res.token, user: res.user, expiresAt: res.expiresAt });
      setShowChangePassword(false);
      setChangeCurrentPassword('');
      setChangeNewPassword('');
      setChangeConfirmPassword('');
      showToast('Password updated successfully.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSubmittingPasswordChange(false);
    }
  };

  const handleLogout = async () => {
    await logout();
  };

  const notifyPublicChanged = () => {
    void refreshBootstrap(token, Boolean(token && includeDrafts));
  };

  if (isResetRoute) {
    return <Navigate to={`/reset-password?${searchParams.toString()}`} replace />;
  }

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[var(--color-bg)] flex items-center justify-center">
        <p className="text-sm text-[var(--color-text-secondary)]">Loading administration portal...</p>
      </div>
    );
  }

  if (adminUnavailable && (!token || !user)) {
    return (
      <main className="min-h-screen bg-[var(--color-bg)] blueprint-subtle flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-[500px] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[12px] p-8 sm:p-10 space-y-5 text-center shadow-[0_20px_50px_-28px_rgb(var(--color-ink-rgb)/0.22)]">
          <Link to="/" className="inline-block">
            <BrandMark />
          </Link>
          <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">
            CMS Administration Unavailable
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
            This public deployment serves the website catalogue, enquiry, and quotation endpoints only. To manage content, enquiries, and email routing in the CMS, open the portal on the full application server.
          </p>
          <div className="pt-2 flex justify-center">
            <Link to="/" className="btn-primary">
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Website</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!token || !user) {
    return (
      <main className="min-h-screen bg-[var(--color-bg)] blueprint-subtle flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-[460px] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[12px] p-8 sm:p-10 space-y-6 shadow-[0_20px_50px_-28px_rgb(var(--color-ink-rgb)/0.22)]">
          <div className="text-center space-y-3">
            <Link to="/" className="inline-block">
              <BrandMark />
            </Link>
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">
              {needsSetup ? 'Claim Admin Account' : authMode === 'forgot' ? 'Forgot Password' : 'CMS Sign In'}
            </h1>
            <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
              {needsSetup
                ? 'First-run setup: create the initial Super Admin account to lock and manage this CMS.'
                : authMode === 'forgot'
                ? 'Enter your CMS email address and we will send a secure password reset link.'
                : 'Sign in with your administrator credentials to manage website content, products, enquiries, and quotations.'}
            </p>
          </div>

          {sessionExpiredNotice && !authError && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-[var(--color-gold-tint)] border border-[var(--color-gold)] text-sm text-[var(--color-gold-ink)] flex items-start gap-2"
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[var(--color-gold)]" />
              <span>{sessionExpiredNotice}</span>
            </div>
          )}

          {authNotice && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-[var(--color-success-bg)] border border-[var(--color-success-border)] text-sm text-[var(--color-success-text)]"
            >
              {authNotice}
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-[var(--color-red-tint)] border border-[var(--color-red)] text-sm text-[var(--color-red-ink)]"
            >
              {authError}
            </div>
          )}

          {needsSetup ? (

            <form onSubmit={handleSetup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">Full Name</label>
                <input
                  required
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  className="mrc-input"
                  placeholder="Administrator name"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">Admin Email</label>
                <input
                  required
                  type="email"
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  className="mrc-input"
                  placeholder="admin@mrcint.com"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
                  Password (10+ characters)
                </label>
                <input
                  required
                  type="password"
                  minLength={10}
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  className="mrc-input"
                  placeholder="Choose a strong password"
                />
              </div>
              <button type="submit" disabled={submittingAuth} className="btn-primary w-full">
                {submittingAuth ? 'Creating Account...' : 'Create Super Admin Account'}
              </button>
            </form>
          ) : authMode === 'forgot' ? (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label htmlFor="admin-forgot-email" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
                  Email Address
                </label>
                <input
                  id="admin-forgot-email"
                  required
                  type="email"
                  autoComplete="username"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="mrc-input"
                  placeholder="name@mrcint.com"
                />
              </div>
              <button type="submit" disabled={submittingAuth} className="btn-primary w-full">
                {submittingAuth ? 'Sending Reset Link...' : 'Send Reset Link'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className="w-full text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-ink)]"
              >
                Back to sign in
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-login-email" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
                  Email Address
                </label>
                <input
                  id="admin-login-email"
                  required
                  type="email"
                  autoComplete="username"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="mrc-input"
                  placeholder="name@mrcint.com"
                />
              </div>
              <div>
                <label htmlFor="admin-login-password" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-login-password"
                    required
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="mrc-input pr-10"
                    placeholder="Enter password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--color-text-secondary)] hover:text-[var(--color-ink)] rounded focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={submittingAuth} className="btn-primary w-full">
                {submittingAuth ? 'Signing In...' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotEmail(loginEmail);
                  setAuthMode('forgot');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className="w-full text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-ink)]"
              >
                Forgot password?
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-[var(--color-border)] text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-ink)]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to website</span>
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  const canEditContent = user.role === 'SUPER_ADMIN' || user.role === 'CONTENT_ADMIN';
  const canManageSales = user.role === 'SUPER_ADMIN' || user.role === 'SALES_USER';

  const navGroups: Array<{
    title: string;
    items: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }>; hidden?: boolean }>;
  }> = [
    {
      title: 'Overview',
      items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
    },
    {
      title: 'Website & Content',
      items: [
        { id: 'pages', label: 'Pages & Sections', icon: FileText },
        { id: 'site-content', label: 'Homepage & Site Copy', icon: Layers },
        { id: 'banners', label: 'Hero Banners', icon: Sparkles },
        { id: 'services', label: 'Services', icon: Wrench },
        { id: 'navigation', label: 'Navigation & Footer', icon: Navigation },
        { id: 'quick-connect', label: 'Quick Connect', icon: MessageCircle },
        { id: 'media', label: 'Media Library', icon: ImageIcon },
      ],
    },
    {
      title: 'Catalogue',
      items: [
        { id: 'categories', label: 'Categories', icon: FolderTree },
        { id: 'products', label: 'Products', icon: Package },
      ],
    },
    {
      title: 'Commercial',
      items: [
        { id: 'quotations', label: 'Quotations', icon: ClipboardList },
        { id: 'enquiries', label: 'Enquiries', icon: MessageSquare },
      ],
    },
    {
      title: 'Configuration',
      items: [
        { id: 'theme', label: 'Theme & Appearance', icon: Palette },
        { id: 'settings', label: 'General & SEO', icon: Settings },
        { id: 'email', label: 'Email & Outbox', icon: Mail },
        { id: 'users', label: 'Users & Roles', icon: Users, hidden: !isSuperAdmin },
        { id: 'audit', label: 'Activity Logs', icon: History, hidden: !isSuperAdmin },
      ],
    },
  ];

  const expiryLabel = expiresAt
    ? new Date(expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-6 overflow-y-auto pr-1">
        <div className="pb-4 border-b border-[var(--color-border)]">
          <BrandMark compact />
          <p className="text-[11px] text-[var(--color-text-secondary)] mt-2 truncate">
            {user.name} · {user.role.replaceAll('_', ' ')}
          </p>
          {expiryLabel && (
            <p className="text-[10px] text-[var(--color-text-muted)] mt-1 flex items-center gap-1 tabular-nums">
              <Clock className="w-3 h-3" />
              <span>Idle timeout: {expiryLabel}</span>
            </p>
          )}
        </div>

        <nav className="space-y-5" aria-label="CMS Navigation">
          {navGroups.map((group) => (
            <div key={group.title}>
              <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--color-gold)]">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {group.items
                  .filter((i) => !i.hidden)
                  .map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileNavOpen(false);
                        }}
                        className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-2.5 text-sm font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--color-navy-tint)] text-[var(--color-navy)]'
                            : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)]'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            active ? 'text-[var(--color-navy)]' : 'text-[var(--color-gold)]'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="pt-4 mt-4 border-t border-[var(--color-border)] space-y-2">
        <Link
          to="/"
          onClick={() => setPreviewMode(true)}
          className="w-full px-3 py-2 rounded-lg flex items-center gap-2 text-sm text-[var(--color-ink)] hover:bg-[var(--color-navy-tint)] hover:text-[var(--color-navy)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>View Public Site</span>
        </Link>
        <button
          type="button"
          onClick={() => {
            setAuthError(null);
            setShowChangePassword(true);
          }}
          className="w-full px-3 py-2 rounded-lg flex items-center gap-2 text-sm text-[var(--color-ink)] hover:bg-[var(--color-navy-tint)] hover:text-[var(--color-navy)] transition-colors cursor-pointer"
        >
          <KeyRound className="w-4 h-4" />
          <span>Change Password</span>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full px-3 py-2 rounded-lg flex items-center gap-2 text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-red-tint)] hover:text-[var(--color-red-ink)] transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-ink)] flex">
      <aside className="hidden lg:block w-[264px] shrink-0 bg-[var(--color-surface-alt)] border-r border-[var(--color-border)] p-5 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 h-16 px-4 bg-[var(--color-bg)]/95 backdrop-blur border-b border-[var(--color-border)] flex items-center justify-between">
          <BrandMark compact />
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open CMS menu"
            className="w-10 h-10 rounded-lg inline-flex items-center justify-center hover:bg-[var(--color-surface-alt)]"
          >
            <Menu className="w-5 h-5" />
          </button>
        </header>

        <main className="flex-1 p-5 sm:p-8 lg:p-10 max-w-[1280px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView token={token} onNavigate={(t) => setActiveTab(t as AdminTab)} />
          )}
          {(activeTab === 'categories' || activeTab === 'products') && (
            <CatalogueManager
              mode={activeTab}
              token={token}
              canEdit={canEditContent}
              onNotify={showToast}
              onPublicChanged={notifyPublicChanged}
            />
          )}
          {activeTab === 'site-content' && (
            <SiteContentManager
              token={token}
              canEdit={canEditContent}
              onNotify={showToast}
              onPublicChanged={notifyPublicChanged}
            />
          )}
          {(activeTab === 'pages' ||
            activeTab === 'banners' ||
            activeTab === 'services' ||
            activeTab === 'navigation') && (
            <ContentManager
              mode={activeTab}
              token={token}
              canEdit={canEditContent}
              onNotify={showToast}
              onPublicChanged={notifyPublicChanged}
            />
          )}
          {(activeTab === 'enquiries' || activeTab === 'quotations') && (
            <SalesManager mode={activeTab} token={token} canManage={canManageSales} onNotify={showToast} />
          )}
          {(activeTab === 'media' ||
            activeTab === 'theme' ||
            activeTab === 'settings' ||
            activeTab === 'quick-connect' ||
            activeTab === 'email' ||
            activeTab === 'users' ||
            activeTab === 'audit') && (
            <SystemManager
              mode={activeTab}
              token={token}
              canEditContent={canEditContent}
              isSuperAdmin={isSuperAdmin}
              onNotify={showToast}
              onPublicChanged={notifyPublicChanged}
            />
          )}
        </main>
      </div>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div onClick={() => setMobileNavOpen(false)} className="absolute inset-0 bg-[var(--color-ink-solid)]/40" />
          <aside className="relative w-[280px] max-w-[85vw] h-full bg-[var(--color-surface-alt)] p-5 border-r border-[var(--color-border)]">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close CMS menu"
              className="absolute top-3 right-3 w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-[var(--color-surface)]"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {showChangePassword && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center px-4">
          <div onClick={() => setShowChangePassword(false)} className="absolute inset-0 bg-[var(--color-ink-solid)]/45" />
          <div className="relative w-full max-w-[440px] bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[12px] p-6 sm:p-8 space-y-5 shadow-[0_24px_60px_-30px_rgb(var(--color-ink-rgb)/0.35)]">
            <div className="space-y-2">
              <h2 className="font-display text-2xl text-[var(--color-ink)] font-medium">Change Password</h2>
              <p className="text-sm text-[var(--color-text-secondary)]">
                Update the password for {user.email}. Other active sessions for this account will be signed out.
              </p>
            </div>
            {authError && (
              <div role="alert" className="p-3.5 rounded-lg bg-[var(--color-red-tint)] border border-[var(--color-red)] text-sm text-[var(--color-red-ink)]">
                {authError}
              </div>
            )}
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label htmlFor="change-current-password" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
                  Current Password
                </label>
                <input
                  id="change-current-password"
                  required
                  type="password"
                  autoComplete="current-password"
                  value={changeCurrentPassword}
                  onChange={(e) => setChangeCurrentPassword(e.target.value)}
                  className="mrc-input"
                  placeholder="Enter current password"
                />
              </div>
              <div>
                <label htmlFor="change-new-password" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
                  New Password
                </label>
                <input
                  id="change-new-password"
                  required
                  type="password"
                  minLength={10}
                  autoComplete="new-password"
                  value={changeNewPassword}
                  onChange={(e) => setChangeNewPassword(e.target.value)}
                  className="mrc-input"
                  placeholder="At least 10 characters"
                />
              </div>
              <div>
                <label htmlFor="change-confirm-password" className="block text-xs font-semibold text-[var(--color-ink)] mb-1.5">
                  Confirm New Password
                </label>
                <input
                  id="change-confirm-password"
                  required
                  type="password"
                  minLength={10}
                  autoComplete="new-password"
                  value={changeConfirmPassword}
                  onChange={(e) => setChangeConfirmPassword(e.target.value)}
                  className="mrc-input"
                  placeholder="Repeat new password"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowChangePassword(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submittingPasswordChange} className="btn-primary">
                  {submittingPasswordChange ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
