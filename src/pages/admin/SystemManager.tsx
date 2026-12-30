import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import {
  DEFAULT_FOOTER_CREDIT,
  DEFAULT_LOGO_URL,
  DEFAULT_PARTNERS_COPY,
  DEFAULT_WHY_CHOOSE_COPY,
  resolveQuickConnect,
} from '../../../shared/defaults.ts';
import type {
  AuditLog,
  EmailDeliveryLog,
  EmailSettings,
  MediaAsset,
  QuickConnectSettings,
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

const HEADING_FONT_OPTIONS = [
  'Playfair Display',
  'Lora',
  'Merriweather',
  'Plus Jakarta Sans',
  'Manrope',
  'Inter',
  'DM Sans',
];

const BODY_FONT_OPTIONS = ['Manrope', 'Inter', 'DM Sans', 'Plus Jakarta Sans', 'Lora'];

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
  colorMode: 'light',
  animationsEnabled: true,
  logoText: 'MRC International FZE',
  logoImageUrl: DEFAULT_LOGO_URL,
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
  const [mediaStorageProvider, setMediaStorageProvider] = useState<string>('local');
  const [durableMediaConfigured, setDurableMediaConfigured] = useState<boolean>(false);
  const [externalMedia, setExternalMedia] = useState<{
    title: string;
    url: string;
    kind: 'IMAGE' | 'VIDEO' | 'DOCUMENT';
    altText: string;
  }>({ title: '', url: '', kind: 'IMAGE', altText: '' });
  const [editingMedia, setEditingMedia] = useState<{ id: string; title: string; altText: string } | null>(null);
  const [editingUser, setEditingUser] = useState<{
    id: string;
    name: string;
    role: UserRole;
    active: boolean;
    newPassword: string;
  } | null>(null);
  const [theme, setTheme] = useState<ThemeSettings | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [emailSettings, setEmailSettings] = useState<EmailSettings | null>(null);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [detectedProvider, setDetectedProvider] = useState<string>('none');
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
        const res = await apiRequest<{
          media: MediaAsset[];
          storageProvider?: string;
          durableMediaConfigured?: boolean;
        }>('/api/admin/media', { token });
        setMedia(res.media);
        setMediaStorageProvider(res.storageProvider || 'local');
        setDurableMediaConfigured(Boolean(res.durableMediaConfigured));
      } else if (mode === 'theme') {
        const res = await apiRequest<{ theme: ThemeSettings }>('/api/admin/theme', { token });
        setTheme({
          ...res.theme,
          colorMode: res.theme.colorMode === 'dark' ? 'dark' : 'light',
          logoImageUrl: res.theme.logoImageUrl || DEFAULT_LOGO_URL,
        });
      } else if (mode === 'settings') {
        const res = await apiRequest<{ settings: WebsiteSettings }>('/api/admin/settings', { token });
        setSettings({
          ...res.settings,
          footerCreditText: res.settings.footerCreditText ?? DEFAULT_FOOTER_CREDIT,
          partnersEyebrow: res.settings.partnersEyebrow ?? DEFAULT_PARTNERS_COPY.eyebrow,
          partnersHeadline: res.settings.partnersHeadline ?? DEFAULT_PARTNERS_COPY.headline,
          partnersDescription: res.settings.partnersDescription ?? DEFAULT_PARTNERS_COPY.description,
          whyChooseUsEyebrow: res.settings.whyChooseUsEyebrow ?? DEFAULT_WHY_CHOOSE_COPY.eyebrow,
          whyChooseUsHeadline: res.settings.whyChooseUsHeadline ?? DEFAULT_WHY_CHOOSE_COPY.headline,
          whyChooseUsDescription: res.settings.whyChooseUsDescription ?? DEFAULT_WHY_CHOOSE_COPY.description,
          quickConnect: resolveQuickConnect(res.settings.quickConnect),
        });
      } else if (mode === 'email') {
        const [es, el] = await Promise.all([
          apiRequest<{ emailSettings: EmailSettings; envConfigured: boolean; detectedProvider?: string }>(
            '/api/admin/email-settings',
            { token }
          ),
          apiRequest<{ logs: EmailDeliveryLog[] }>('/api/admin/email-logs', { token }),
        ]);
        setEmailSettings(es.emailSettings);
        setEnvConfigured(es.envConfigured);
        setDetectedProvider(es.detectedProvider || 'none');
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

  if (loading) return <div className="h-52 rounded-lg bg-[var(--color-surface-alt)] animate-pulse" />;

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
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Media Library</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Manage images, videos, and PDF datasheets. Copy URLs into products, services, logos, or banners.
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

        {!durableMediaConfigured && (
          <div className="p-3.5 rounded-lg bg-[#FCF5E7] border border-[var(--color-gold)] text-xs text-[#6B4A11]">
            Direct file uploads are using <strong>{mediaStorageProvider}</strong> mode. For permanent serverless uploads on Vercel, configure Cloudinary or S3 environment variables—or register a persistent HTTPS media URL below.
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}

        {canEditContent && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              try {
                await apiRequest('/api/admin/media/external', {
                  method: 'POST',
                  token,
                  body: externalMedia,
                });
                setExternalMedia({ title: '', url: '', kind: 'IMAGE', altText: '' });
                onNotify('External media asset added.');
                await load();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to register external media URL.');
              }
            }}
            className="p-4 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
          >
            <input
              required
              placeholder="Asset Title"
              className="mrc-input !min-h-[40px]"
              value={externalMedia.title}
              onChange={(e) => setExternalMedia({ ...externalMedia, title: e.target.value })}
            />
            <input
              required
              placeholder="https://... or /assets/..."
              className="mrc-input !min-h-[40px] md:col-span-2"
              value={externalMedia.url}
              onChange={(e) => setExternalMedia({ ...externalMedia, url: e.target.value })}
            />
            <select
              className="mrc-input !min-h-[40px]"
              value={externalMedia.kind}
              onChange={(e) =>
                setExternalMedia({ ...externalMedia, kind: e.target.value as 'IMAGE' | 'VIDEO' | 'DOCUMENT' })
              }
            >
              <option value="IMAGE">Image</option>
              <option value="DOCUMENT">PDF / Document</option>
              <option value="VIDEO">Video</option>
            </select>
            <button type="submit" className="btn-secondary !min-h-[40px] !py-1.5 !text-sm">
              Add External URL
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {media.map((asset) => {
            const isEditing = editingMedia?.id === asset.id;
            return (
              <div
                key={asset.id}
                className="rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden"
              >
                {asset.kind === 'IMAGE' ? (
                  <img
                    src={asset.url}
                    alt={asset.altText || asset.title}
                    className="w-full h-44 object-cover bg-[var(--color-surface-alt)]"
                  />
                ) : (
                  <div className="w-full h-44 bg-[var(--color-surface-alt)] flex items-center justify-center text-sm font-semibold text-[var(--color-text-secondary)]">
                    {asset.kind}
                  </div>
                )}
                <div className="p-4 space-y-2">
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        className="mrc-input !min-h-[34px] !py-1 !text-xs"
                        value={editingMedia.title}
                        onChange={(e) => setEditingMedia({ ...editingMedia, title: e.target.value })}
                        placeholder="Title"
                      />
                      <input
                        className="mrc-input !min-h-[34px] !py-1 !text-xs"
                        value={editingMedia.altText}
                        onChange={(e) => setEditingMedia({ ...editingMedia, altText: e.target.value })}
                        placeholder="Alt text"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiRequest(`/api/admin/media/${asset.id}`, {
                                method: 'PUT',
                                token,
                                body: { title: editingMedia.title, altText: editingMedia.altText },
                              });
                              setEditingMedia(null);
                              onNotify('Media metadata saved.');
                              await load();
                            } catch (err) {
                              setError(err instanceof Error ? err.message : 'Unable to save media metadata.');
                            }
                          }}
                          className="btn-primary !min-h-[32px] !py-1 !px-3 !text-xs"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMedia(null)}
                          className="btn-secondary !min-h-[32px] !py-1 !px-3 !text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-[var(--color-ink)] truncate">{asset.title}</p>
                      <input readOnly value={asset.url} className="mrc-input !min-h-[34px] !py-1 !text-xs" />
                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(asset.url);
                              onNotify('URL copied.');
                            }}
                            className="text-xs font-semibold text-[var(--color-ink)] underline decoration-[var(--color-gold)] underline-offset-4 cursor-pointer"
                          >
                            Copy URL
                          </button>
                          {canEditContent && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingMedia({
                                  id: asset.id,
                                  title: asset.title,
                                  altText: asset.altText || '',
                                })
                              }
                              className="text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-ink)] cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                        {canEditContent && (
                          <button
                            type="button"
                            aria-label={`Delete ${asset.title}`}
                            onClick={async () => {
                              setError(null);
                              try {
                                await apiRequest(`/api/admin/media/${asset.id}`, { method: 'DELETE', token });
                                onNotify(`Removed "${asset.title}".`);
                                await load();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Unable to delete media asset.');
                              }
                            }}
                            className="text-xs text-[var(--color-text-muted)] hover:text-[#C93E3C] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (mode === 'theme' && theme) {
    const isDark = theme.colorMode === 'dark';
    const btnContrast = contrastRatio(theme.primaryRed, '#FFFFFF');
    const bgContrast = contrastRatio(isDark ? '#0F1724' : theme.ivoryBg, isDark ? '#F1F5F9' : '#182230');

    const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setUploadingLogo(true);
      setError(null);
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const dataBase64 = String(reader.result || '');
          const uploaded = await apiRequest<{ asset: MediaAsset }>('/api/admin/media/upload', {
            method: 'POST',
            token,
            body: { title: `logo-${file.name}`, mimeType: file.type, dataBase64, altText: theme.logoText },
          });
          const next = { ...theme, logoImageUrl: uploaded.asset.url };
          setTheme(next);
          applyThemePreview(next);
          onNotify('Logo uploaded. Click "Publish Theme" to update every instance on the site.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to upload logo.');
        } finally {
          setUploadingLogo(false);
        }
      };
      reader.onerror = () => {
        setError('Unable to read logo file.');
        setUploadingLogo(false);
      };
      reader.readAsDataURL(file);
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Theme &amp; Appearance</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Changes drive both the public website and this CMS portal from one shared theme configuration.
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
                <span>Restore Default</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    setError(null);
                    const res = await apiRequest<{ theme: ThemeSettings }>('/api/admin/theme', {
                      method: 'PUT',
                      token,
                      body: theme,
                    });
                    setTheme(res.theme);
                    applyThemePreview(null);
                    onNotify('Theme & logo published across website and CMS.');
                    onPublicChanged();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to publish theme.');
                  }
                }}
                className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
              >
                <Save className="w-4 h-4" />
                <span>Publish Theme</span>
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}

        <div className="p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl text-[var(--color-ink)]">Global Brand Logo</h2>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                Updating the logo here replaces every instance in the header, footer, mobile drawer, and CMS.
              </p>
            </div>
            {canEditContent && (
              <label className="btn-secondary !min-h-[38px] !py-1.5 !px-4 !text-xs cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingLogo ? 'Uploading...' : 'Upload New Logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-4 p-4 rounded-lg border border-[var(--color-border)] bg-white flex items-center justify-center min-h-[84px]">
              <img
                src={theme.logoImageUrl || DEFAULT_LOGO_URL}
                alt={theme.logoText}
                className="max-h-14 w-auto object-contain"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold mb-1.5">Logo Alt Text</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={theme.logoText}
                onChange={(e) => {
                  const next = { ...theme, logoText: e.target.value };
                  setTheme(next);
                  applyThemePreview(next);
                }}
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold mb-1.5">Logo Image URL</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={theme.logoImageUrl}
                onChange={(e) => {
                  const next = { ...theme, logoImageUrl: e.target.value };
                  setTheme(next);
                  applyThemePreview(next);
                }}
              />
            </div>
          </div>
        </div>

        <div className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-alt)] text-xs sm:text-sm flex flex-wrap gap-6">
          <span>
            Primary Button Contrast: <strong className="tabular-nums">{btnContrast.toFixed(2)}:1</strong>{' '}
            {btnContrast >= 4.5 ? '(AA Pass)' : '(Low Contrast Warning)'}
          </span>
          <span>
            Page Contrast: <strong className="tabular-nums">{bgContrast.toFixed(2)}:1</strong>{' '}
            {bgContrast >= 4.5 ? '(AA Pass)' : '(Low Contrast Warning)'}
          </span>
        </div>

        <div className="p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-semibold mb-1.5">Color Mode (Website &amp; CMS)</label>
            <div className="grid grid-cols-2 gap-2">
              {(['light', 'dark'] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  disabled={!canEditContent}
                  onClick={() => {
                    const next = { ...theme, colorMode: choice };
                    setTheme(next);
                    applyThemePreview(next);
                  }}
                  className={`min-h-[42px] rounded-md border text-sm font-semibold capitalize cursor-pointer transition-colors ${
                    (theme.colorMode || 'light') === choice
                      ? 'bg-[var(--color-navy)] text-white border-[var(--color-navy)]'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-border)]'
                  }`}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Heading Font</label>
            <select
              disabled={!canEditContent}
              className="mrc-input"
              value={theme.headingFont}
              onChange={(e) => {
                const next = { ...theme, headingFont: e.target.value };
                setTheme(next);
                applyThemePreview(next);
              }}
            >
              {HEADING_FONT_OPTIONS.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Body Font</label>
            <select
              disabled={!canEditContent}
              className="mrc-input"
              value={theme.bodyFont}
              onChange={(e) => {
                const next = { ...theme, bodyFont: e.target.value };
                setTheme(next);
                applyThemePreview(next);
              }}
            >
              {BODY_FONT_OPTIONS.map((font) => (
                <option key={font} value={font}>
                  {font}
                </option>
              ))}
            </select>
          </div>

          {(
            [
              ['ivoryBg', 'Primary Background'],
              ['ivoryWarmBg', 'Card / Surface Background'],
              ['sandBg', 'Secondary Surface'],
              ['champagneGold', 'Gold Accent'],
              ['primaryRed', 'Primary Brand Color'],
              ['primaryRedHover', 'Brand Hover Color'],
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
                  className="w-11 h-11 rounded border border-[var(--color-border)] cursor-pointer"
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
    const qc = resolveQuickConnect(settings.quickConnect);
    const updateQc = (patch: Partial<QuickConnectSettings>) =>
      setSettings({ ...settings, quickConnect: { ...qc, ...patch } });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">General &amp; SEO Settings</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Manage company contact details, footer credits, Quick Connect channels, section copy, and SEO defaults.
            </p>
          </div>
          {canEditContent && (
            <button
              type="button"
              onClick={async () => {
                try {
                  setError(null);
                  await apiRequest('/api/admin/settings', { method: 'PUT', token, body: settings });
                  onNotify('Global settings saved and published.');
                  onPublicChanged();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Unable to save settings.');
                }
              }}
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Save className="w-4 h-4" />
              <span>Save Settings</span>
            </button>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}

        <div className="p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
          <h2 className="font-display text-xl text-[var(--color-ink)]">Company &amp; Footer</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Company Name</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.companyName}
                onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Primary Email</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.email}
                onChange={(e) => setSettings({ ...settings, email: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Address</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.address}
                onChange={(e) => setSettings({ ...settings, address: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Mobile Display</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.mobile}
                onChange={(e) => setSettings({ ...settings, mobile: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Mobile Link (tel:)</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.mobileHref}
                onChange={(e) => setSettings({ ...settings, mobileHref: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Landline Display</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.landline}
                onChange={(e) => setSettings({ ...settings, landline: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Landline Link (tel:)</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.landlineHref}
                onChange={(e) => setSettings({ ...settings, landlineHref: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Directions URL</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.directionsUrl}
                onChange={(e) => setSettings({ ...settings, directionsUrl: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Company Footer Intro</label>
              <textarea
                rows={2}
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.companyIntro}
                onChange={(e) => setSettings({ ...settings, companyIntro: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Copyright Text (supports &#123;year&#125;)</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.copyrightText}
                onChange={(e) => setSettings({ ...settings, copyrightText: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Footer Credit Text</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.footerCreditText || ''}
                onChange={(e) => setSettings({ ...settings, footerCreditText: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default SEO Title</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.defaultSeoTitle}
                onChange={(e) => setSettings({ ...settings, defaultSeoTitle: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default SEO Description</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.defaultSeoDescription}
                onChange={(e) => setSettings({ ...settings, defaultSeoDescription: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-[var(--color-ink)]">Quick Connect Widget</h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Configure status text, WhatsApp, Email, Mobile call link, greeting, and starter messages.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                disabled={!canEditContent}
                checked={qc.enabled}
                onChange={(e) => updateQc({ enabled: e.target.checked })}
                className="accent-[var(--color-navy)]"
              />
              Show Quick Connect Widget
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Widget Title</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={qc.title}
                onChange={(e) => updateQc({ title: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Status Text</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={qc.statusText}
                placeholder="Chris is Online"
                onChange={(e) => updateQc({ statusText: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">WhatsApp Number (digits only)</label>
              <input
                disabled={!canEditContent}
                className="mrc-input tabular-nums"
                value={qc.whatsappNumber}
                placeholder="971547795472"
                onChange={(e) => updateQc({ whatsappNumber: e.target.value.replace(/[^\d]/g, '') })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">WhatsApp Display Number</label>
              <input
                disabled={!canEditContent}
                className="mrc-input tabular-nums"
                value={qc.whatsappDisplay}
                placeholder="+971 54 779 5472"
                onChange={(e) => updateQc({ whatsappDisplay: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quick Connect Email</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={qc.email}
                placeholder="info@mrcint.com"
                onChange={(e) => updateQc({ email: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quick Connect Mobile</label>
              <input
                disabled={!canEditContent}
                className="mrc-input tabular-nums"
                value={qc.mobile}
                placeholder="+971 50 550 8798"
                onChange={(e) => updateQc({ mobile: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Mobile Call Link (tel:)</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={qc.mobileHref}
                placeholder="tel:+971505508798"
                onChange={(e) => updateQc({ mobileHref: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Default Pre-filled Message</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={qc.defaultMessage}
                onChange={(e) => updateQc({ defaultMessage: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Greeting Copy</label>
              <textarea
                rows={2}
                disabled={!canEditContent}
                className="mrc-input"
                value={qc.greeting}
                onChange={(e) => updateQc({ greeting: e.target.value })}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--color-border)] space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--color-gold)]">
                Quick Message Topics
              </p>
              {canEditContent && (
                <button
                  type="button"
                  onClick={() =>
                    updateQc({
                      topics: [
                        ...qc.topics,
                        { id: `topic-${Date.now().toString(36)}`, label: 'New Topic', text: 'Hello, I have a question.' },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-navy)] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Topic</span>
                </button>
              )}
            </div>
            {qc.topics.map((topic, idx) => (
              <div key={topic.id} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                <input
                  disabled={!canEditContent}
                  className="mrc-input md:col-span-4 !min-h-[38px] !text-xs"
                  placeholder="Button label"
                  value={topic.label}
                  onChange={(e) => {
                    const next = [...qc.topics];
                    next[idx] = { ...topic, label: e.target.value };
                    updateQc({ topics: next });
                  }}
                />
                <input
                  disabled={!canEditContent}
                  className="mrc-input md:col-span-7 !min-h-[38px] !text-xs"
                  placeholder="Pre-filled message"
                  value={topic.text}
                  onChange={(e) => {
                    const next = [...qc.topics];
                    next[idx] = { ...topic, text: e.target.value };
                    updateQc({ topics: next });
                  }}
                />
                {canEditContent && (
                  <button
                    type="button"
                    aria-label={`Remove ${topic.label}`}
                    onClick={() => updateQc({ topics: qc.topics.filter((_, i) => i !== idx) })}
                    className="md:col-span-1 flex justify-center text-[var(--color-text-muted)] hover:text-[#C93E3C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-5">
          <h2 className="font-display text-xl text-[var(--color-ink)]">Editorial Section Copy</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Partner Brands Eyebrow</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.partnersEyebrow || ''}
                onChange={(e) => setSettings({ ...settings, partnersEyebrow: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Partner Brands Headline</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.partnersHeadline || ''}
                onChange={(e) => setSettings({ ...settings, partnersHeadline: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Partner Brands Description</label>
              <textarea
                rows={2}
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.partnersDescription || ''}
                onChange={(e) => setSettings({ ...settings, partnersDescription: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Why Choose Us Eyebrow</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.whyChooseUsEyebrow || ''}
                onChange={(e) => setSettings({ ...settings, whyChooseUsEyebrow: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Why Choose Us Headline</label>
              <input
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.whyChooseUsHeadline || ''}
                onChange={(e) => setSettings({ ...settings, whyChooseUsHeadline: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Why Choose Us Description</label>
              <textarea
                rows={2}
                disabled={!canEditContent}
                className="mrc-input"
                value={settings.whyChooseUsDescription || ''}
                onChange={(e) => setSettings({ ...settings, whyChooseUsDescription: e.target.value })}
              />
            </div>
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
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">
              Email Configuration &amp; Outbox
            </h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              {envConfigured
                ? `Server email provider credentials detected (${detectedProvider.toUpperCase()}).`
                : 'No SMTP or Resend credentials detected in environment variables — outgoing notifications are queued honestly in the outbox.'}
            </p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={async () => {
                try {
                  setError(null);
                  await apiRequest('/api/admin/email-settings', { method: 'PUT', token, body: emailSettings });
                  onNotify('Email routing saved.');
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'Unable to save email settings.';
                  setError(msg);
                  onNotify(msg);
                }
              }}
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Save className="w-4 h-4" />
              <span>Save Email Settings</span>
            </button>
          )}
        </div>
        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}

        <div className="p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] grid grid-cols-1 md:grid-cols-3 gap-4">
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

        <div className="p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
          <div>
            <h2 className="font-display text-xl text-[var(--color-ink)] font-medium">
              Destination Routing
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
              Separate multiple recipient emails with commas. Changing these overrides the default server fallback.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {([
              { key: 'GENERAL', label: 'General Enquiries' },
              { key: 'PRODUCT', label: 'Product Enquiries' },
              { key: 'SERVICE', label: 'Service Enquiries' },
              { key: 'QUOTATION', label: 'Quotation Requests (RFQ)' },
            ] as const).map(({ key, label }) => {
              const rule = emailSettings.routing[key];
              return (
                <div
                  key={key}
                  className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--color-ink)]">{label}</span>
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isSuperAdmin}
                        checked={rule.sendAcknowledgement}
                        onChange={(e) =>
                          setEmailSettings({
                            ...emailSettings,
                            routing: {
                              ...emailSettings.routing,
                              [key]: { ...rule, sendAcknowledgement: e.target.checked },
                            },
                          })
                        }
                        className="accent-[#C93E3C]"
                      />
                      <span>Send customer copy</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-secondary)] mb-1">
                      To
                    </label>
                    <input
                      disabled={!isSuperAdmin}
                      className="mrc-input !min-h-[38px] !text-sm"
                      value={rule.to.join(', ')}
                      onChange={(e) =>
                        setEmailSettings({
                          ...emailSettings,
                          routing: {
                            ...emailSettings.routing,
                            [key]: {
                              ...rule,
                              to: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            },
                          },
                        })
                      }
                      placeholder="sales@mrcint.com"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--color-text-secondary)] mb-1">
                      CC (optional)
                    </label>
                    <input
                      disabled={!isSuperAdmin}
                      className="mrc-input !min-h-[38px] !text-sm"
                      value={rule.cc.join(', ')}
                      onChange={(e) =>
                        setEmailSettings({
                          ...emailSettings,
                          routing: {
                            ...emailSettings.routing,
                            [key]: {
                              ...rule,
                              cc: e.target.value
                                .split(',')
                                .map((s) => s.trim())
                                .filter(Boolean),
                            },
                          },
                        })
                      }
                      placeholder="manager@mrcint.com"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {isSuperAdmin && (
          <div className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] flex flex-wrap items-end gap-3">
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
                try {
                  setError(null);
                  const res = await apiRequest<{ result: { status: string; errorMessage?: string } }>(
                    '/api/admin/email/test',
                    { method: 'POST', token, body: { toEmail: testEmail } }
                  );
                  onNotify(
                    res.result.errorMessage
                      ? `Test email result: ${res.result.status} — ${res.result.errorMessage}`
                      : `Test email result: ${res.result.status}`
                  );
                  await load();
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'Unable to send test email.';
                  setError(msg);
                  onNotify(msg);
                }
              }}
              className="btn-secondary !min-h-[40px] !py-1.5 !px-4 !text-sm"
            >
              Send Test
            </button>
          </div>
        )}

        <div className="overflow-x-auto bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px]">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
              <tr>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">To</th>
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {emailLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-sm text-[var(--color-text-secondary)] text-center">
                    No notification logs recorded yet.
                  </td>
                </tr>
              ) : (
                emailLogs.map((log) => (
                  <React.Fragment key={log.id}>
                    <tr className="border-t border-[var(--color-border)] text-sm">
                      <td className="py-3 px-4 font-semibold tabular-nums">{log.referenceNumber}</td>
                      <td className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                        {log.recipientRole === 'CUSTOMER'
                          ? 'Customer'
                          : log.recipientRole === 'TEST' || log.relatedType === 'TEST'
                          ? 'Test'
                          : 'Internal'}
                      </td>
                      <td className="py-3 px-4 text-[var(--color-text-secondary)]">{log.to.join(', ')}</td>
                      <td className="py-3 px-4 text-[var(--color-ink)] max-w-[260px] truncate">{log.subject}</td>
                      <td className="py-3 px-4 font-medium">{log.status}</td>
                      <td className="py-3 px-4 text-right">
                        {log.status === 'SENT' ? (
                          <span className="text-xs text-[var(--color-text-secondary)]">Delivered</span>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                setError(null);
                                const res = await apiRequest<{ log: EmailDeliveryLog }>(
                                  `/api/admin/email-logs/${log.id}/retry`,
                                  { method: 'POST', token }
                                );
                                onNotify(
                                  res.log.errorMessage
                                    ? `Retry result: ${res.log.status} — ${res.log.errorMessage}`
                                    : `Retry result: ${res.log.status}`
                                );
                                await load();
                              } catch (err) {
                                const msg = err instanceof Error ? err.message : 'Unable to retry email.';
                                setError(msg);
                                onNotify(msg);
                              }
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-ink)] hover:text-[var(--color-navy)] cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Retry</span>
                          </button>
                        )}
                      </td>
                    </tr>
                    {log.errorMessage && (log.status === 'FAILED' || log.status === 'QUEUED') && (
                      <tr className="bg-[var(--color-bg)] text-xs text-[#8A6017]">
                        <td colSpan={6} className="py-2 px-4 border-t border-[var(--color-border)]">
                          <span className="font-semibold">
                            {log.status === 'FAILED' ? 'Delivery error:' : 'Queued reason:'}
                          </span>{' '}
                          {log.errorMessage}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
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
        <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Users &amp; Roles</h1>
        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}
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
          className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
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
        <div className="overflow-x-auto bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px]">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Active</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isEditing = editingUser?.id === u.id;
                return (
                  <tr key={u.id} className="border-t border-[var(--color-border)] text-sm">
                    <td className="py-3 px-4 font-semibold">
                      {isEditing ? (
                        <input
                          className="mrc-input !min-h-[34px] !py-1 !text-xs"
                          value={editingUser.name}
                          onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                        />
                      ) : (
                        u.name
                      )}
                    </td>
                    <td className="py-3 px-4 text-[var(--color-text-secondary)]">{u.email}</td>
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <select
                          className="mrc-input !min-h-[34px] !py-1 !text-xs"
                          value={editingUser.role}
                          onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value as UserRole })}
                        >
                          <option value="CONTENT_ADMIN">Content Admin</option>
                          <option value="SALES_USER">Sales User</option>
                          <option value="READ_ONLY">Read-Only</option>
                          <option value="SUPER_ADMIN">Super Admin</option>
                        </select>
                      ) : (
                        u.role
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <label className="inline-flex items-center gap-1.5 text-xs">
                          <input
                            type="checkbox"
                            checked={editingUser.active}
                            onChange={(e) => setEditingUser({ ...editingUser, active: e.target.checked })}
                          />
                          <span>{editingUser.active ? 'Active' : 'Disabled'}</span>
                        </label>
                      ) : u.active ? (
                        'Active'
                      ) : (
                        'Disabled'
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-2">
                          <input
                            type="password"
                            minLength={10}
                            placeholder="New password (optional)"
                            className="mrc-input !min-h-[34px] !py-1 !text-xs !w-44"
                            value={editingUser.newPassword}
                            onChange={(e) => setEditingUser({ ...editingUser, newPassword: e.target.value })}
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              try {
                                await apiRequest(`/api/admin/users/${u.id}`, {
                                  method: 'PUT',
                                  token,
                                  body: {
                                    name: editingUser.name,
                                    role: editingUser.role,
                                    active: editingUser.active,
                                    newPassword: editingUser.newPassword || '',
                                  },
                                });
                                setEditingUser(null);
                                onNotify(`Updated user ${u.email}.`);
                                await load();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Unable to update user.');
                              }
                            }}
                            className="text-xs font-semibold text-[var(--color-navy)] hover:underline cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUser(null)}
                            className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingUser({
                                id: u.id,
                                name: u.name,
                                role: u.role,
                                active: u.active,
                                newPassword: '',
                              })
                            }
                            className="text-xs font-semibold text-[var(--color-ink)] hover:text-[var(--color-navy)] cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setError(null);
                              try {
                                await apiRequest(`/api/admin/users/${u.id}`, { method: 'DELETE', token });
                                onNotify(`Removed user ${u.email}.`);
                                await load();
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Unable to delete user.');
                              }
                            }}
                            aria-label={`Delete ${u.email}`}
                            className="inline-flex items-center text-[var(--color-text-muted)] hover:text-[#C93E3C] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Activity Logs</h1>
      <div className="overflow-x-auto bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px]">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead className="bg-[var(--color-surface-alt)] text-xs uppercase tracking-wider text-[var(--color-text-secondary)]">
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
                <td colSpan={4} className="p-6 text-sm text-[var(--color-text-secondary)] text-center">
                  No activity recorded yet.
                </td>
              </tr>
            ) : (
              auditLogs.map((log) => (
                <tr key={log.id} className="border-t border-[var(--color-border)] text-sm">
                  <td className="py-3 px-4 text-xs tabular-nums text-[var(--color-text-secondary)]">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-3 px-4">
                    {log.actorName} · {log.actorRole}
                  </td>
                  <td className="py-3 px-4 font-semibold">{log.action}</td>
                  <td className="py-3 px-4 text-[var(--color-text-secondary)]">{log.summary}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
