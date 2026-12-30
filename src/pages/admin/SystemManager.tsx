import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import type {
  AuditLog,
  EmailDeliveryLog,
  EmailSettings,
  MediaAsset,
  SafeAdminUser,
  ThemeSettings,
  UserRole,
  WebsiteSettings,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';
import { useApp } from '../../lib/appContext.tsx';

interface SystemManagerProps {
  mode: 'media' | 'theme' | 'settings' | 'email' | 'users' | 'audit';
  token: string;
  canEditContent: boolean;
  isSuperAdmin: boolean;
  onNotify: (msg: string) => void;
  onPublicChanged: () => void;
}

const DEFAULT_THEME: Omit<ThemeSettings, 'updatedAt'> = {
  ivoryBg: '#FAFBFC',
  ivoryWarmBg: '#FFFFFF',
  sandBg: '#F2F5F8',
  champagneGold: '#C89028',
  primaryRed: '#1A4378',
  primaryRedHover: '#143560',
  primaryRedPressed: '#102B4F',
  buttonRadiusPx: 4,
  headingFont: 'Playfair Display',
  bodyFont: 'Manrope',
  headerStyle: 'solid_ivory',
  footerBg: '#F2F5F8',
  animationsEnabled: true,
  logoText: 'MRC International FZE',
  logoImageUrl: '/assets/aistudio/mrc-logo-4-blue-global-4_c702b543.png',
};

function contrastRatio(hex1: string, hex2: string): number {
  const lum = (hex: string) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return 0.5;
    const rgb = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
    const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const l1 = lum(hex1);
  const l2 = lum(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export const SystemManager: React.FC<SystemManagerProps> = ({
  mode,
  token,
  canEditContent,
  isSuperAdmin,
  onNotify,
  onPublicChanged,
}) => {
  const { applyThemePreview } = useApp();
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [theme, setTheme] = useState<ThemeSettings | null>(null);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [emailSettings, setEmailSettings] = useState<EmailSettings | null>(null);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [emailLogs, setEmailLogs] = useState<EmailDeliveryLog[]>([]);
  const [testEmail, setTestEmail] = useState('info@mrcint.com');
  const [users, setUsers] = useState<SafeAdminUser[]>([]);
  const [newUser, setNewUser] = useState<{ name: string; email: string; role: UserRole; password: string }>({
    name: '',
    email: '',
    role: 'CONTENT_ADMIN',
    password: '',
  });
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'media') {
        const res = await apiRequest<{ media: MediaAsset[] }>('/api/admin/media', { token });
        setMedia(res.media);
      } else if (mode === 'theme') {
        const res = await apiRequest<{ theme: ThemeSettings }>('/api/admin/theme', { token });
        setTheme(res.theme);
      } else if (mode === 'settings') {
        const res = await apiRequest<{ settings: WebsiteSettings }>('/api/admin/settings', { token });
        setSettings(res.settings);
      } else if (mode === 'email') {
        const [es, el] = await Promise.all([
          apiRequest<{ emailSettings: EmailSettings; envConfigured: boolean }>('/api/admin/email-settings', {
            token,
          }),
          apiRequest<{ logs: EmailDeliveryLog[] }>('/api/admin/email-logs', { token }),
        ]);
        setEmailSettings(es.emailSettings);
        setEnvConfigured(es.envConfigured);
        setEmailLogs(el.logs);
      } else if (mode === 'users' && isSuperAdmin) {
        const res = await apiRequest<{ users: SafeAdminUser[] }>('/api/admin/users', { token });
        setUsers(res.users);
      } else if (mode === 'audit' && isSuperAdmin) {
        const res = await apiRequest<{ logs: AuditLog[] }>('/api/admin/audit-logs', { token });
        setAuditLogs(res.logs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load settings.');
    } finally {
      setLoading(false);
    }
  }, [mode, token, isSuperAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <div className="h-52 rounded-lg bg-[#EDE2D0] animate-pulse" />;

  if (mode === 'media') {
    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataBase64 = String(reader.result || '');
          await apiRequest('/api/admin/media/upload', {
            method: 'POST',
            token,
            body: { title: file.name, mimeType: file.type, dataBase64, altText: file.name },
          });
          onNotify(`Uploaded ${file.name}.`);
          await load();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Upload failed.');
        }
      };
      reader.readAsDataURL(file);
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[#282421] font-medium">Media Library</h1>
            <p className="text-sm text-[#645C54] mt-1">
              Manage images, videos, and PDF datasheets. Copy URLs into products, services, or banners.
            </p>
          </div>
          {canEditContent && (
            <label className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Upload Asset</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4,video/webm"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          )}
        </div>

        {error && <div className="p-3.5 rounded-lg bg-[#FCE3E1] border border-[#E66B68] text-sm">{error}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {media.map((asset) => (
            <div key={asset.id} className="rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] overflow-hidden">
              {asset.kind === 'IMAGE' ? (
                <img
                  src={asset.url}
                  alt={asset.altText || asset.title}
                  className="w-full h-44 object-cover bg-[#EDE2D0]"
                />
              ) : (
                <div className="w-full h-44 bg-[#EDE2D0] flex items-center justify-center text-sm font-semibold text-[#645C54]">
                  {asset.kind}
                </div>
              )}
              <div className="p-4 space-y-2">
                <p className="text-sm font-semibold text-[#282421] truncate">{asset.title}</p>
                <input readOnly value={asset.url} className="mrc-input !min-h-[34px] !py-1 !text-xs" />
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(asset.url);
                      onNotify('URL copied.');
                    }}
                    className="text-xs font-semibold text-[#282421] underline decoration-[#F28B88] underline-offset-4 cursor-pointer"
                  >
                    Copy URL
                  </button>
                  {canEditContent && asset.source === 'UPLOADED' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/admin/media/${asset.id}`, { method: 'DELETE', token });
                        await load();
                      }}
                      className="text-xs text-[#756A60] hover:text-[#B42318]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'theme' && theme) {
    const btnContrast = contrastRatio(theme.primaryRed, '#FFFFFF');
    const bgContrast = contrastRatio(theme.ivoryBg, '#182230');

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[#282421] font-medium">Theme &amp; Appearance</h1>
            <p className="text-sm text-[#645C54] mt-1">
              Preview and publish Porcelain light design tokens with live WCAG contrast validation.
            </p>
          </div>
          {canEditContent && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const reset = { ...DEFAULT_THEME, updatedAt: new Date().toISOString() };
                  setTheme(reset);
                  applyThemePreview(reset);
                }}
                className="btn-secondary !min-h-[42px] !py-2 !px-4 !text-sm"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restore Default Theme</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await apiRequest<{ theme: ThemeSettings }>('/api/admin/theme', {
                    method: 'PUT',
                    token,
                    body: theme,
                  });
                  setTheme(res.theme);
                  applyThemePreview(null);
                  onNotify('Theme published.');
                  onPublicChanged();
                }}
                className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
              >
                <Save className="w-4 h-4" />
                <span>Publish Theme</span>
              </button>
            </div>
          )}
        </div>

        <div className="p-4 rounded-lg border border-[#DED3C4] bg-[#F3EBDE] text-xs sm:text-sm flex flex-wrap gap-6">
          <span>
            Button Contrast (Charcoal on Soft Red):{' '}
            <strong className="tabular-nums">{btnContrast.toFixed(2)}:1</strong>{' '}
            {btnContrast >= 4.5 ? '(AA Pass)' : '(Low Contrast Warning)'}
          </span>
          <span>
            Body Contrast (Charcoal on Ivory):{' '}
            <strong className="tabular-nums">{bgContrast.toFixed(2)}:1</strong>{' '}
            {bgContrast >= 4.5 ? '(AA Pass)' : '(Low Contrast Warning)'}
          </span>
        </div>

        <div className="p-6 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {(
            [
              ['ivoryBg', 'Primary Ivory Background'],
              ['ivoryWarmBg', 'Warm Ivory Background'],
              ['sandBg', 'Secondary Sand Background'],
              ['champagneGold', 'Champagne Gold Accent'],
              ['primaryRed', 'Primary Soft Light Red'],
              ['primaryRedHover', 'Button Hover Red'],
              ['footerBg', 'Footer Background'],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs font-semibold mb-1.5">{label}</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!canEditContent}
                  value={theme[key]}
                  onChange={(e) => {
                    const next = { ...theme, [key]: e.target.value };
                    setTheme(next);
                    applyThemePreview(next);
                  }}
                  className="w-11 h-11 rounded border border-[#DED3C4] cursor-pointer"
                />
                <input
                  disabled={!canEditContent}
                  value={theme[key]}
                  onChange={(e) => {
                    const next = { ...theme, [key]: e.target.value };
                    setTheme(next);
                    applyThemePreview(next);
                  }}
                  className="mrc-input !min-h-[42px] tabular-nums"
                />
              </div>
            </div>
          ))}
          <div>
            <label className="block text-xs font-semibold mb-1.5">Logo Text</label>
            <input
              disabled={!canEditContent}
              className="mrc-input"
              value={theme.logoText}
              onChange={(e) => setTheme({ ...theme, logoText: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Button Radius (px)</label>
            <input
              type="number"
              min={0}
              max={24}
              disabled={!canEditContent}
              className="mrc-input"
              value={theme.buttonRadiusPx}
              onChange={(e) => {
                const next = { ...theme, buttonRadiusPx: Number(e.target.value) };
                setTheme(next);
                applyThemePreview(next);
              }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'settings' && settings) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[#282421] font-medium">General &amp; SEO Settings</h1>
            <p className="text-sm text-[#645C54] mt-1">
              Central company contact details, directions link, copyright, and SEO defaults.
            </p>
          </div>
          {canEditContent && (
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/admin/settings', { method: 'PUT', token, body: settings });
                onNotify('Global settings saved.');
                onPublicChanged();
              }}
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Save className="w-4 h-4" />
              <span>Save Settings</span>
            </button>
          )}
        </div>

        <div className="p-6 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Company Name</label>
            <input
              className="mrc-input"
              value={settings.companyName}
              onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Primary Email</label>
            <input
              className="mrc-input"
              value={settings.email}
              onChange={(e) => setSettings({ ...settings, email: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Address</label>
            <input
              className="mrc-input"
              value={settings.address}
              onChange={(e) => setSettings({ ...settings, address: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Mobile Display</label>
            <input
              className="mrc-input"
              value={settings.mobile}
              onChange={(e) => setSettings({ ...settings, mobile: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Landline Display</label>
            <input
              className="mrc-input"
              value={settings.landline}
              onChange={(e) => setSettings({ ...settings, landline: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Directions URL</label>
            <input
              className="mrc-input"
              value={settings.directionsUrl}
              onChange={(e) => setSettings({ ...settings, directionsUrl: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Company Footer Intro</label>
            <textarea
              rows={2}
              className="mrc-input"
              value={settings.companyIntro}
              onChange={(e) => setSettings({ ...settings, companyIntro: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Default SEO Title</label>
            <input
              className="mrc-input"
              value={settings.defaultSeoTitle}
              onChange={(e) => setSettings({ ...settings, defaultSeoTitle: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Copyright Text</label>
            <input
              className="mrc-input"
              value={settings.copyrightText}
              onChange={(e) => setSettings({ ...settings, copyrightText: e.target.value })}
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Default SEO Description</label>
            <textarea
              rows={2}
              className="mrc-input"
              value={settings.defaultSeoDescription}
              onChange={(e) => setSettings({ ...settings, defaultSeoDescription: e.target.value })}
            />
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'email' && emailSettings) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[#282421] font-medium">Email Configuration &amp; Outbox</h1>
            <p className="text-sm text-[#645C54] mt-1">
              {envConfigured
                ? 'Server email provider credentials detected.'
                : 'No SMTP or Resend credentials detected in environment variables — outgoing notifications are queued honestly in the outbox.'}
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={async () => {
                await apiRequest('/api/admin/email-settings', { method: 'PUT', token, body: emailSettings });
                onNotify('Email routing saved.');
              }}
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Save className="w-4 h-4" />
              <span>Save Email Settings</span>
            </button>
          )}
        </div>

        <div className="p-6 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Provider</label>
            <select
              disabled={!isSuperAdmin}
              className="mrc-input"
              value={emailSettings.provider}
              onChange={(e) =>
                setEmailSettings({
                  ...emailSettings,
                  provider: e.target.value as EmailSettings['provider'],
                })
              }
            >
              <option value="none">Unconfigured (Queue only)</option>
              <option value="smtp">SMTP (env vars)</option>
              <option value="resend">Resend (env vars)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Sender Name</label>
            <input
              disabled={!isSuperAdmin}
              className="mrc-input"
              value={emailSettings.fromName}
              onChange={(e) => setEmailSettings({ ...emailSettings, fromName: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Sender Email</label>
            <input
              disabled={!isSuperAdmin}
              className="mrc-input"
              value={emailSettings.fromEmail}
              onChange={(e) => setEmailSettings({ ...emailSettings, fromEmail: e.target.value })}
            />
          </div>
        </div>

        {isSuperAdmin && (
          <div className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#F3EBDE] flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-semibold mb-1">Send Test Notification</label>
              <input
                type="email"
                className="mrc-input !min-h-[40px]"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await apiRequest<{ result: { status: string; errorMessage?: string } }>(
                  '/api/admin/email/test',
                  { method: 'POST', token, body: { toEmail: testEmail } }
                );
                onNotify(`Test email result: ${res.result.status}`);
                await load();
              }}
              className="btn-secondary !min-h-[40px] !py-1.5 !px-4 !text-sm bg-[#FAF7F0]"
            >
              Send Test
            </button>
          </div>
        )}

        <div className="overflow-x-auto bg-[#FFFEFA] border border-[#DED3C4] rounded-[10px]">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead className="bg-[#F3EBDE] text-xs uppercase tracking-wider text-[#645C54]">
              <tr>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">To</th>
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {emailLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-sm text-[#645C54] text-center">
                    No notification logs recorded yet.
                  </td>
                </tr>
              ) : (
                emailLogs.map((log) => (
                  <tr key={log.id} className="border-t border-[#EDE2D0] text-sm">
                    <td className="py-3 px-4 font-semibold tabular-nums">{log.referenceNumber}</td>
                    <td className="py-3 px-4 text-[#645C54]">{log.to.join(', ')}</td>
                    <td className="py-3 px-4 text-[#282421] max-w-[260px] truncate">{log.subject}</td>
                    <td className="py-3 px-4 font-medium">{log.status}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/admin/email-logs/${log.id}/retry`, {
                            method: 'POST',
                            token,
                          });
                          onNotify('Retry attempted.');
                          await load();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#282421] hover:text-[#E66B68] cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'users') {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl text-[#282421] font-medium">Users &amp; Roles</h1>
        {error && <div className="p-3.5 rounded-lg bg-[#FCE3E1] border border-[#E66B68] text-sm">{error}</div>}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await apiRequest('/api/admin/users', { method: 'POST', token, body: newUser });
              setNewUser({ name: '', email: '', role: 'CONTENT_ADMIN', password: '' });
              onNotify('Team member added.');
              await load();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to add user.');
            }
          }}
          className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#F3EBDE] grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <input
            required
            placeholder="Full Name"
            className="mrc-input !min-h-[40px]"
            value={newUser.name}
            onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
          />
          <input
            required
            type="email"
            placeholder="Email"
            className="mrc-input !min-h-[40px]"
            value={newUser.email}
            onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
          />
          <select
            className="mrc-input !min-h-[40px]"
            value={newUser.role}
            onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
          >
            <option value="CONTENT_ADMIN">Content Admin</option>
            <option value="SALES_USER">Sales User</option>
            <option value="READ_ONLY">Read-Only</option>
            <option value="SUPER_ADMIN">Super Admin</option>
          </select>
          <input
            required
            type="password"
            minLength={10}
            placeholder="Password (10+ chars)"
            className="mrc-input !min-h-[40px]"
            value={newUser.password}
            onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
          />
          <button type="submit" className="btn-primary !min-h-[40px] !py-1.5 !text-sm">
            Add User
          </button>
        </form>
        <div className="overflow-x-auto bg-[#FFFEFA] border border-[#DED3C4] rounded-[10px]">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[#F3EBDE] text-xs uppercase tracking-wider text-[#645C54]">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Active</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-[#EDE2D0] text-sm">
                  <td className="py-3 px-4 font-semibold">{u.name}</td>
                  <td className="py-3 px-4 text-[#645C54]">{u.email}</td>
                  <td className="py-3 px-4">{u.role}</td>
                  <td className="py-3 px-4">{u.active ? 'Active' : 'Disabled'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // AUDIT LOGS
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl text-[#282421] font-medium">Activity Logs</h1>
      <div className="overflow-x-auto bg-[#FFFEFA] border border-[#DED3C4] rounded-[10px]">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead className="bg-[#F3EBDE] text-xs uppercase tracking-wider text-[#645C54]">
            <tr>
              <th className="py-3 px-4">Time</th>
              <th className="py-3 px-4">Actor</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Summary</th>
            </tr>
          </thead>
          <tbody>
            {auditLogs.length === 0 ? (
              <tr>
                <td colSpan={4} className="p-6 text-sm text-[#645C54] text-center">
                  No activity recorded yet.
                </td>
              </tr>
            ) : (
              auditLogs.map((log) => (
                <tr key={log.id} className="border-t border-[#EDE2D0] text-sm">
                  <td className="py-3 px-4 text-xs tabular-nums text-[#645C54]">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4">
                    {log.actorName} · {log.actorRole}
                  </td>
                  <td className="py-3 px-4 font-semibold">{log.action}</td>
                  <td className="py-3 px-4 text-[#645C54]">{log.summary}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
