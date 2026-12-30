import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ClipboardList,
  FileText,
  FolderTree,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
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
import { Link } from 'react-router-dom';
import type { SafeAdminUser } from '../../../shared/types.ts';
import { BrandMark } from '../../components/BrandMark.tsx';
import { apiRequest } from '../../lib/api.ts';
import { useApp } from '../../lib/appContext.tsx';
import { CatalogueManager } from './CatalogueManager.tsx';
import { ContentManager } from './ContentManager.tsx';
import { DashboardView } from './DashboardView.tsx';
import { SalesManager } from './SalesManager.tsx';
import { SystemManager } from './SystemManager.tsx';

type AdminTab =
  | 'dashboard'
  | 'pages'
  | 'banners'
  | 'categories'
  | 'products'
  | 'services'
  | 'enquiries'
  | 'quotations'
  | 'media'
  | 'navigation'
  | 'theme'
  | 'email'
  | 'users'
  | 'settings'
  | 'audit';

export const AdminPage: React.FC = () => {
  const { refreshBootstrap, showToast } = useApp();

  // In-memory Bearer token only (never persisted in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SafeAdminUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [setupName, setSetupName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    document.title = 'CMS Administration | MRC International';
    apiRequest<{ needsSetup: boolean }>('/api/auth/status')
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false))
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmittingAuth(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeAdminUser }>('/api/auth/setup', {
        method: 'POST',
        body: { name: setupName, email: setupEmail, password: setupPassword },
      });
      setToken(res.token);
      setUser(res.user);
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
    setSubmittingAuth(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeAdminUser }>('/api/auth/login', {
        method: 'POST',
        body: { email: loginEmail, password: loginPassword },
      });
      setToken(res.token);
      setUser(res.user);
      setLoginPassword('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await apiRequest('/api/auth/logout', { method: 'POST', token }).catch(() => {});
    }
    setToken(null);
    setUser(null);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#FAF7F0] flex items-center justify-center">
        <p className="text-sm text-[#645C54]">Loading administration portal...</p>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <main className="min-h-screen bg-[#FAF7F0] blueprint-subtle flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-[460px] bg-[#FFFEFA] border border-[#C5A36A]/55 rounded-[12px] p-8 sm:p-10 space-y-6">
          <div className="text-center space-y-3">
            <Link to="/" className="inline-block">
              <BrandMark />
            </Link>
            <h1 className="font-display text-3xl text-[#282421] font-medium">
              {needsSetup ? 'Claim Admin Account' : 'CMS Sign In'}
            </h1>
            <p className="text-sm text-[#645C54] leading-relaxed">
              {needsSetup
                ? 'First-run setup: create the initial Super Admin account to lock and manage your MRC International CMS.'
                : 'Sign in with your administrator credentials to manage website content, products, enquiries, and quotations.'}
            </p>
          </div>

          {authError && (
            <div role="alert" className="p-3.5 rounded-lg bg-[#FCE3E1] border border-[#E66B68] text-sm text-[#282421]">
              {authError}
            </div>
          )}

          {needsSetup ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Full Name</label>
                <input
                  required
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  className="mrc-input"
                  placeholder="Administrator name"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Admin Email</label>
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
                <label className="block text-xs font-semibold mb-1.5">Password (10+ characters)</label>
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
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Email Address</label>
                <input
                  required
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="mrc-input"
                  placeholder="name@mrcint.com"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Password</label>
                <input
                  required
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="mrc-input"
                  placeholder="••••••••••"
                />
              </div>
              <button type="submit" disabled={submittingAuth} className="btn-primary w-full">
                {submittingAuth ? 'Signing In...' : 'Sign In'}
              </button>
            </form>
          )}

          <div className="pt-2 border-t border-[#EDE2D0] text-center">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#645C54] hover:text-[#282421]"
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
        { id: 'banners', label: 'Hero Banners', icon: Sparkles },
        { id: 'services', label: 'Services', icon: Wrench },
        { id: 'navigation', label: 'Navigation & Footer', icon: Navigation },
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

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-6 overflow-y-auto pr-1">
        <div className="pb-4 border-b border-[#DED3C4]">
          <BrandMark compact />
          <p className="text-[11px] text-[#756A60] mt-2">
            {user.name} · {user.role.replaceAll('_', ' ')}
          </p>
        </div>

        <nav className="space-y-5" aria-label="CMS Navigation">
          {navGroups.map((group) => (
            <div key={group.title}>
              <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#96744A]">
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
                            ? 'bg-[#FCE3E1] text-[#282421]'
                            : 'text-[#4C453E] hover:bg-[#EDE2D0]/70 hover:text-[#282421]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0 text-[#96744A]" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      <div className="pt-4 mt-4 border-t border-[#DED3C4] space-y-2">
        <Link
          to="/"
          className="w-full px-3 py-2 rounded-lg flex items-center gap-2 text-sm text-[#4C453E] hover:bg-[#EDE2D0]/70"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>View Public Site</span>
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full px-3 py-2 rounded-lg flex items-center gap-2 text-sm text-[#4C453E] hover:bg-[#FCE3E1] cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF7F0] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 bg-[#F3EBDE] border-r border-[#DED3C4] p-5 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top header */}
        <header className="lg:hidden sticky top-0 z-30 h-16 px-4 bg-[#FAF7F0]/95 backdrop-blur border-b border-[#DED3C4] flex items-center justify-between">
          <BrandMark compact />
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open CMS menu"
            className="w-10 h-10 rounded-lg inline-flex items-center justify-center hover:bg-[#EDE2D0]"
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
              onPublicChanged={() => void refreshBootstrap()}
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
              onPublicChanged={() => void refreshBootstrap()}
            />
          )}
          {(activeTab === 'enquiries' || activeTab === 'quotations') && (
            <SalesManager mode={activeTab} token={token} canManage={canManageSales} onNotify={showToast} />
          )}
          {(activeTab === 'media' ||
            activeTab === 'theme' ||
            activeTab === 'settings' ||
            activeTab === 'email' ||
            activeTab === 'users' ||
            activeTab === 'audit') && (
            <SystemManager
              mode={activeTab}
              token={token}
              canEditContent={canEditContent}
              isSuperAdmin={isSuperAdmin}
              onNotify={showToast}
              onPublicChanged={() => void refreshBootstrap()}
            />
          )}
        </main>
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div onClick={() => setMobileNavOpen(false)} className="absolute inset-0 bg-[#282421]/35" />
          <aside className="relative w-[280px] max-w-[85vw] h-full bg-[#F3EBDE] p-5 border-r border-[#C5A36A]">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close CMS menu"
              className="absolute top-3 right-3 w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-[#EDE2D0]"
            >
              <X className="w-5 h-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}
    </div>
  );
};
