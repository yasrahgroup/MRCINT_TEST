import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, History, Plus, Save, Trash2 } from 'lucide-react';
import {
  TARGET_PAGE_OPTIONS,
  addNavItem,
  moveNavItem,
  removeNavItem,
  updateNavItem,
} from '../../../shared/navigation.ts';
import type {
  BannerConfig,
  BannerSlide,
  CmsPage,
  NavigationItem,
  PublicationStatus,
  ServiceItem,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';

interface ContentProps {
  mode: 'pages' | 'banners' | 'services' | 'navigation';
  token: string;
  canEdit: boolean;
  onNotify: (msg: string) => void;
  onPublicChanged: () => void;
}

const NAV_LOCATIONS: Array<{ key: NavigationItem['location']; title: string; hint: string }> = [
  {
    key: 'HEADER',
    title: 'Header Navbar',
    hint: 'Controls desktop links, hover dropdown groups, CTA button(s), and the mobile drawer.',
  },
  {
    key: 'FOOTER_COMPANY',
    title: 'Footer Company Links',
    hint: 'Manage footer company links and target routes.',
  },
  {
    key: 'FOOTER_LEGAL',
    title: 'Footer Legal Links',
    hint: 'Manage footer policy and legal links.',
  },
];

export const ContentManager: React.FC<ContentProps> = ({
  mode,
  token,
  canEdit,
  onNotify,
  onPublicChanged,
}) => {
  const [pages, setPages] = useState<CmsPage[]>([]);
  const [activePageId, setActivePageId] = useState<string>('');
  const [pageDraft, setPageDraft] = useState<CmsPage | null>(null);
  const [newPageOpen, setNewPageOpen] = useState(false);
  const [newPageDraft, setNewPageDraft] = useState({ name: '', slug: '', title: '' });
  const [pendingDeletePageId, setPendingDeletePageId] = useState<string | null>(null);
  const [pendingDeleteServiceId, setPendingDeleteServiceId] = useState<string | null>(null);

  const [banners, setBanners] = useState<BannerSlide[]>([]);
  const [bannerConfig, setBannerConfig] = useState<BannerConfig>({
    autoplay: true,
    intervalMs: 7000,
    pauseOnHover: true,
  });

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [navItems, setNavItems] = useState<NavigationItem[]>([]);
  const [newNavDraft, setNewNavDraft] = useState<{
    label: string;
    url: string;
    location: NavigationItem['location'];
    parentId: string;
    isCta: boolean;
    openInNewTab: boolean;
    visible: boolean;
  }>({
    label: '',
    url: '/',
    location: 'HEADER',
    parentId: '',
    isCta: false,
    openInNewTab: false,
    visible: true,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === 'pages') {
        const res = await apiRequest<{ pages: CmsPage[] }>('/api/admin/pages', { token });
        setPages(res.pages);
        const first = res.pages.find((p) => p.id === activePageId) || res.pages[0];
        if (first) {
          setActivePageId(first.id);
          setPageDraft(structuredClone(first));
        }
      } else if (mode === 'banners') {
        const res = await apiRequest<{ banners: BannerSlide[]; config: BannerConfig }>('/api/admin/banners', {
          token,
        });
        setBanners(res.banners);
        setBannerConfig(res.config);
      } else if (mode === 'services') {
        const res = await apiRequest<{ services: ServiceItem[] }>('/api/admin/services', { token });
        setServices(res.services);
      } else {
        const res = await apiRequest<{ navigation: NavigationItem[] }>('/api/admin/navigation', { token });
        setNavItems(res.navigation);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load content.');
    } finally {
      setLoading(false);
    }
  }, [mode, token, activePageId]);

  useEffect(() => {
    void load();
  }, [mode, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const savePage = async () => {
    if (!pageDraft) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ page: CmsPage }>(`/api/admin/pages/${pageDraft.id}`, {
        method: 'PUT',
        token,
        body: {
          title: pageDraft.title,
          seoTitle: pageDraft.seoTitle,
          seoDescription: pageDraft.seoDescription,
          status: pageDraft.status,
          sections: pageDraft.sections,
          revisionNote: 'Saved from CMS page editor',
        },
      });
      setPages((prev) => prev.map((p) => (p.id === res.page.id ? res.page : p)));
      setPageDraft(structuredClone(res.page));
      onNotify(`Saved "${res.page.name}".`);
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save page.');
    } finally {
      setSaving(false);
    }
  };

  const restoreRevision = async (revId: string) => {
    if (!pageDraft) return;
    try {
      const res = await apiRequest<{ page: CmsPage }>(`/api/admin/pages/${pageDraft.id}/restore/${revId}`, {
        method: 'POST',
        token,
      });
      setPageDraft(structuredClone(res.page));
      setPages((prev) => prev.map((p) => (p.id === res.page.id ? res.page : p)));
      onNotify('Previous revision restored.');
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore revision.');
    }
  };

  const handleSaveNavigation = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ navigation: NavigationItem[] }>('/api/admin/navigation', {
        method: 'PUT',
        token,
        body: { items: navItems },
      });
      setNavItems(res.navigation);
      onNotify('Navigation saved and published.');
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save navigation.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddNavItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNavDraft.label.trim() || !newNavDraft.url.trim()) {
      setError('Both label and target link are required.');
      return;
    }
    setError(null);
    const id = `nav-${Date.now().toString(36)}`;
    const next = addNavItem(navItems, {
      id,
      label: newNavDraft.label.trim(),
      url: newNavDraft.url.trim(),
      location: newNavDraft.location,
      parentId:
        newNavDraft.location === 'HEADER' && newNavDraft.parentId ? newNavDraft.parentId : undefined,
      isCta: newNavDraft.location === 'HEADER' ? newNavDraft.isCta : false,
      openInNewTab: newNavDraft.openInNewTab,
      visible: newNavDraft.visible,
    });
    setNavItems(next);
    setNewNavDraft({
      label: '',
      url: '/',
      location: newNavDraft.location,
      parentId: '',
      isCta: false,
      openInNewTab: false,
      visible: true,
    });
    onNotify('Added navbar item. Click "Save & Publish" to apply changes.');
  };

  if (loading) return <div className="h-56 rounded-lg bg-[var(--color-surface-alt)] animate-pulse" />;

  if (mode === 'pages') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Website Management</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Edit page copy, imagery, CTAs, section visibility, and restore prior revisions.
            </p>
          </div>
          {canEdit && pageDraft && (
            <button
              type="button"
              onClick={savePage}
              disabled={saving}
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save & Publish'}</span>
            </button>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActivePageId(p.id);
                setPageDraft(structuredClone(p));
                setPendingDeletePageId(null);
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors ${
                p.id === activePageId
                  ? 'bg-[var(--color-navy)] text-white'
                  : 'bg-[var(--color-surface-alt)] text-[var(--color-ink)] border border-[var(--color-border)] hover:bg-[var(--color-navy-tint)]'
              }`}
            >
              {p.name}
            </button>
          ))}
          {canEdit && (
            <button
              type="button"
              onClick={() => setNewPageOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold border border-dashed border-[var(--color-gold)] text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Page</span>
            </button>
          )}
        </div>

        {canEdit && newPageOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              try {
                const res = await apiRequest<{ page: CmsPage }>('/api/admin/pages', {
                  method: 'POST',
                  token,
                  body: {
                    name: newPageDraft.name,
                    slug: newPageDraft.slug || undefined,
                    title: newPageDraft.title || newPageDraft.name,
                    status: 'DRAFT',
                  },
                });
                setPages((prev) => [...prev, res.page]);
                setActivePageId(res.page.id);
                setPageDraft(structuredClone(res.page));
                setNewPageDraft({ name: '', slug: '', title: '' });
                setNewPageOpen(false);
                onNotify(`Created draft page "${res.page.name}" (/pages/${res.page.slug}).`);
                onPublicChanged();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Unable to create page.');
              }
            }}
            className="p-4 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <input
              required
              placeholder="Page Name (e.g. Certifications)"
              className="mrc-input !min-h-[40px]"
              value={newPageDraft.name}
              onChange={(e) => setNewPageDraft({ ...newPageDraft, name: e.target.value })}
            />
            <input
              placeholder="URL Slug (optional)"
              className="mrc-input !min-h-[40px]"
              value={newPageDraft.slug}
              onChange={(e) => setNewPageDraft({ ...newPageDraft, slug: e.target.value })}
            />
            <input
              placeholder="Heading Title"
              className="mrc-input !min-h-[40px]"
              value={newPageDraft.title}
              onChange={(e) => setNewPageDraft({ ...newPageDraft, title: e.target.value })}
            />
            <div className="flex gap-2">
              <button type="submit" className="btn-primary !min-h-[40px] !py-1.5 !px-4 !text-xs flex-1">
                Create Page
              </button>
              <button
                type="button"
                onClick={() => setNewPageOpen(false)}
                className="btn-secondary !min-h-[40px] !py-1.5 !px-3 !text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {canEdit &&
          pageDraft &&
          !['home', 'privacy-policy', 'terms-and-conditions'].includes(pageDraft.slug) && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[var(--color-surface-alt)] border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)]">
              <span>
                Public route: <code className="font-mono text-[var(--color-ink)]">/pages/{pageDraft.slug}</code>
              </span>
              {pendingDeletePageId === pageDraft.id ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      setError(null);
                      try {
                        await apiRequest(`/api/admin/pages/${pageDraft.id}`, { method: 'DELETE', token });
                        const remaining = pages.filter((p) => p.id !== pageDraft.id);
                        setPages(remaining);
                        setActivePageId(remaining[0]?.id || '');
                        setPageDraft(remaining[0] ? structuredClone(remaining[0]) : null);
                        setPendingDeletePageId(null);
                        onNotify(`Deleted page "${pageDraft.name}".`);
                        onPublicChanged();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Unable to delete page.');
                      }
                    }}
                    className="font-semibold text-[#C93E3C] hover:underline cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeletePageId(null)}
                    className="text-[var(--color-text-muted)] hover:text-[var(--color-ink)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setPendingDeletePageId(pageDraft.id)}
                  className="inline-flex items-center gap-1 font-semibold text-[#C93E3C] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Page</span>
                </button>
              )}
            </div>
          )}

        {pageDraft && (
          <div className="space-y-6">
            <div className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Page Title</label>
                <input
                  disabled={!canEdit}
                  className="mrc-input"
                  value={pageDraft.title}
                  onChange={(e) => setPageDraft({ ...pageDraft, title: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Publication Status</label>
                <select
                  disabled={!canEdit}
                  className="mrc-input"
                  value={pageDraft.status}
                  onChange={(e) => setPageDraft({ ...pageDraft, status: e.target.value as PublicationStatus })}
                >
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">SEO Title</label>
                <input
                  disabled={!canEdit}
                  className="mrc-input"
                  value={pageDraft.seoTitle}
                  onChange={(e) => setPageDraft({ ...pageDraft, seoTitle: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">SEO Description</label>
                <input
                  disabled={!canEdit}
                  className="mrc-input"
                  value={pageDraft.seoDescription}
                  onChange={(e) => setPageDraft({ ...pageDraft, seoDescription: e.target.value })}
                />
              </div>
            </div>

            {pageDraft.sections.map((sec, idx) => (
              <div
                key={sec.id}
                className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl text-[var(--color-ink)]">
                    Section: {sec.label || sec.key}
                  </h2>
                  <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={sec.visible}
                      onChange={(e) => {
                        const next = [...pageDraft.sections];
                        next[idx] = { ...sec, visible: e.target.checked };
                        setPageDraft({ ...pageDraft, sections: next });
                      }}
                      className="accent-[var(--color-navy)]"
                    />
                    Visible on website
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Label</label>
                    <input
                      disabled={!canEdit}
                      className="mrc-input"
                      value={sec.label || ''}
                      onChange={(e) => {
                        const next = [...pageDraft.sections];
                        next[idx] = { ...sec, label: e.target.value };
                        setPageDraft({ ...pageDraft, sections: next });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Heading</label>
                    <input
                      disabled={!canEdit}
                      className="mrc-input"
                      value={sec.title}
                      onChange={(e) => {
                        const next = [...pageDraft.sections];
                        next[idx] = { ...sec, title: e.target.value };
                        setPageDraft({ ...pageDraft, sections: next });
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Body Copy</label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    className="mrc-input"
                    value={sec.body || ''}
                    onChange={(e) => {
                      const next = [...pageDraft.sections];
                      next[idx] = { ...sec, body: e.target.value };
                      setPageDraft({ ...pageDraft, sections: next });
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Image URL</label>
                    <input
                      disabled={!canEdit}
                      className="mrc-input"
                      value={sec.imageUrl || ''}
                      onChange={(e) => {
                        const next = [...pageDraft.sections];
                        next[idx] = { ...sec, imageUrl: e.target.value };
                        setPageDraft({ ...pageDraft, sections: next });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">CTA Label</label>
                    <input
                      disabled={!canEdit}
                      className="mrc-input"
                      value={sec.ctaLabel || ''}
                      onChange={(e) => {
                        const next = [...pageDraft.sections];
                        next[idx] = { ...sec, ctaLabel: e.target.value };
                        setPageDraft({ ...pageDraft, sections: next });
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">CTA Link</label>
                    <input
                      disabled={!canEdit}
                      className="mrc-input"
                      value={sec.ctaLink || ''}
                      onChange={(e) => {
                        const next = [...pageDraft.sections];
                        next[idx] = { ...sec, ctaLink: e.target.value };
                        setPageDraft({ ...pageDraft, sections: next });
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}

            {pageDraft.revisions.length > 0 && (
              <div className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] space-y-3">
                <h3 className="inline-flex items-center gap-2 font-display text-lg text-[var(--color-ink)]">
                  <History className="w-4 h-4 text-[var(--color-gold)]" />
                  <span>Revision History</span>
                </h3>
                <ul className="space-y-2 text-sm">
                  {pageDraft.revisions.slice(0, 6).map((rev) => (
                    <li
                      key={rev.id}
                      className="flex items-center justify-between border-b border-[var(--color-border)] pb-2"
                    >
                      <span>
                        {new Date(rev.savedAt).toLocaleString()} · {rev.savedBy} · {rev.note}
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => restoreRevision(rev.id)}
                          className="text-xs font-semibold underline decoration-[var(--color-gold)] underline-offset-4 cursor-pointer"
                        >
                          Restore
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'banners') {
    const saveBanner = async (slide: BannerSlide) => {
      try {
        await apiRequest(`/api/admin/banners/${slide.id}`, { method: 'PUT', token, body: slide });
        onNotify(`Saved slide "${slide.headline}".`);
        onPublicChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save slide.');
      }
    };

    const saveConfig = async () => {
      try {
        await apiRequest('/api/admin/banners/config', { method: 'PUT', token, body: bannerConfig });
        onNotify('Banner playback configuration saved.');
        onPublicChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save config.');
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Banner Management</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Configure homepage hero slides, video banners, and autoplay timing.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={async () => {
                const res = await apiRequest<{ banner: BannerSlide }>('/api/admin/banners', {
                  method: 'POST',
                  token,
                  body: {
                    label: 'New Slide',
                    headline: 'Industrial Solutions',
                    description: 'Update description and media in the editor below.',
                    mediaType: 'IMAGE',
                    desktopImageUrl: banners[0]?.desktopImageUrl || '',
                    primaryCtaLabel: 'Explore Products',
                    primaryCtaLink: '/products',
                    secondaryCtaLabel: 'Request a Quote',
                    secondaryCtaLink: '/request-quote',
                    displayOrder: banners.length + 1,
                    status: 'DRAFT',
                  },
                });
                setBanners((prev) => [...prev, res.banner]);
                onNotify('Added draft banner slide.');
              }}
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Slide</span>
            </button>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}

        <div className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] flex flex-wrap items-end gap-5">
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={bannerConfig.autoplay}
              onChange={(e) => setBannerConfig({ ...bannerConfig, autoplay: e.target.checked })}
              className="accent-[var(--color-navy)]"
            />
            Autoplay
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={bannerConfig.pauseOnHover}
              onChange={(e) => setBannerConfig({ ...bannerConfig, pauseOnHover: e.target.checked })}
              className="accent-[var(--color-navy)]"
            />
            Pause on hover
          </label>
          <div>
            <label className="block text-xs font-semibold mb-1">Slide Interval (ms)</label>
            <input
              type="number"
              disabled={!canEdit}
              min={3000}
              max={20000}
              step={500}
              className="mrc-input !w-32 !min-h-[38px]"
              value={bannerConfig.intervalMs}
              onChange={(e) => setBannerConfig({ ...bannerConfig, intervalMs: Number(e.target.value) })}
            />
          </div>
          {canEdit && (
            <button type="button" onClick={saveConfig} className="btn-secondary !min-h-[38px] !py-1.5 !px-4 !text-sm">
              Save Playback
            </button>
          )}
        </div>

        {banners.map((slide, idx) => (
          <div
            key={slide.id}
            className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl text-[var(--color-ink)]">
                Slide {idx + 1}: {slide.label}
              </h2>
              {canEdit && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => saveBanner(slide)}
                    className="btn-primary !min-h-[38px] !py-1.5 !px-4 !text-xs"
                  >
                    Save Slide
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/banners/${slide.id}`, { method: 'DELETE', token });
                      setBanners((prev) => prev.filter((b) => b.id !== slide.id));
                      onPublicChanged();
                    }}
                    className="text-xs text-[var(--color-text-muted)] hover:text-[#C93E3C] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                placeholder="Small Label"
                className="mrc-input"
                value={slide.label}
                onChange={(e) => {
                  const next = [...banners];
                  next[idx] = { ...slide, label: e.target.value };
                  setBanners(next);
                }}
              />
              <input
                placeholder="Headline"
                className="mrc-input"
                value={slide.headline}
                onChange={(e) => {
                  const next = [...banners];
                  next[idx] = { ...slide, headline: e.target.value };
                  setBanners(next);
                }}
              />
              <select
                className="mrc-input"
                value={slide.status}
                onChange={(e) => {
                  const next = [...banners];
                  next[idx] = { ...slide, status: e.target.value as PublicationStatus };
                  setBanners(next);
                }}
              >
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
            <textarea
              rows={2}
              className="mrc-input"
              value={slide.description}
              onChange={(e) => {
                const next = [...banners];
                next[idx] = { ...slide, description: e.target.value };
                setBanners(next);
              }}
            />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                className="mrc-input"
                value={slide.mediaType}
                onChange={(e) => {
                  const next = [...banners];
                  next[idx] = { ...slide, mediaType: e.target.value as 'IMAGE' | 'VIDEO' };
                  setBanners(next);
                }}
              >
                <option value="IMAGE">Image Slide</option>
                <option value="VIDEO">Video Banner</option>
              </select>
              <input
                placeholder="Desktop Image URL"
                className="mrc-input"
                value={slide.desktopImageUrl}
                onChange={(e) => {
                  const next = [...banners];
                  next[idx] = { ...slide, desktopImageUrl: e.target.value };
                  setBanners(next);
                }}
              />
              <input
                placeholder="Video URL (optional)"
                className="mrc-input"
                value={slide.videoUrl || ''}
                onChange={(e) => {
                  const next = [...banners];
                  next[idx] = { ...slide, videoUrl: e.target.value };
                  setBanners(next);
                }}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === 'services') {
    const saveService = async (srv: ServiceItem) => {
      try {
        await apiRequest(`/api/admin/services/${srv.id}`, { method: 'PUT', token, body: srv });
        onNotify(`Saved service "${srv.title}".`);
        onPublicChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to save service.');
      }
    };

    const addService = async () => {
      setError(null);
      try {
        const nextNum = String(services.length + 1).padStart(2, '0');
        const res = await apiRequest<{ service: ServiceItem }>('/api/admin/services', {
          method: 'POST',
          token,
          body: {
            numberLabel: nextNum,
            title: `New Service ${nextNum}`,
            shortDescription: 'Describe this engineering or supply service.',
            detailedDescription: '',
            highlights: [],
            imageUrl: '',
            iconName: 'Compass',
            ctaLabel: 'Enquire Now',
            displayOrder: services.length + 1,
            status: 'DRAFT',
          },
        });
        setServices((prev) => [...prev, res.service]);
        onNotify(`Created draft service "${res.service.title}".`);
        onPublicChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create service.');
      }
    };

    const deleteService = async (srv: ServiceItem) => {
      setError(null);
      try {
        await apiRequest(`/api/admin/services/${srv.id}`, { method: 'DELETE', token });
        setServices((prev) => prev.filter((item) => item.id !== srv.id));
        setPendingDeleteServiceId(null);
        onNotify(`Deleted service "${srv.title}".`);
        onPublicChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to delete service.');
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Services Management</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Published services appear automatically in the homepage showcase and Let&apos;s Talk enquiry dropdown.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={addService}
              className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Service</span>
            </button>
          )}
        </div>
        {error && (
          <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
            {error}
          </div>
        )}
        {services.map((srv, idx) => (
          <div
            key={srv.id}
            className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl text-[var(--color-ink)]">
                {srv.numberLabel}. {srv.title}
              </h2>
              {canEdit && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => saveService(srv)}
                    className="btn-primary !min-h-[38px] !py-1.5 !px-4 !text-xs"
                  >
                    Save Service
                  </button>
                  {pendingDeleteServiceId === srv.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => deleteService(srv)}
                        className="text-xs font-semibold text-[#C93E3C] hover:underline px-2 cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteServiceId(null)}
                        className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-ink)] px-1 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteServiceId(srv.id)}
                      aria-label={`Delete ${srv.title}`}
                      className="p-2 rounded text-[var(--color-text-muted)] hover:text-[#C93E3C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                className="mrc-input"
                value={srv.title}
                onChange={(e) => {
                  const next = [...services];
                  next[idx] = { ...srv, title: e.target.value };
                  setServices(next);
                }}
              />
              <input
                className="mrc-input"
                placeholder="Image URL"
                value={srv.imageUrl}
                onChange={(e) => {
                  const next = [...services];
                  next[idx] = { ...srv, imageUrl: e.target.value };
                  setServices(next);
                }}
              />
              <select
                className="mrc-input"
                value={srv.status}
                onChange={(e) => {
                  const next = [...services];
                  next[idx] = { ...srv, status: e.target.value as PublicationStatus };
                  setServices(next);
                }}
              >
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft</option>
              </select>
            </div>
            <textarea
              rows={2}
              className="mrc-input"
              value={srv.shortDescription}
              onChange={(e) => {
                const next = [...services];
                next[idx] = { ...srv, shortDescription: e.target.value };
                setServices(next);
              }}
            />
            <textarea
              rows={2}
              className="mrc-input"
              value={srv.detailedDescription}
              onChange={(e) => {
                const next = [...services];
                next[idx] = { ...srv, detailedDescription: e.target.value };
                setServices(next);
              }}
            />
          </div>
        ))}
      </div>
    );
  }

  const headerTopLevelOptions = navItems.filter((i) => i.location === 'HEADER' && !i.parentId && !i.isCta);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">Navigation &amp; Footer Links</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-1">
            Add, edit, reorder, hide, or remove header navbar and footer links. Publish to update the live site.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveNavigation}
            className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Publishing...' : 'Save & Publish'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#8F2826]">
          {error}
        </div>
      )}

      {canEdit && (
        <form
          onSubmit={handleAddNavItem}
          className="p-5 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] space-y-4"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-gold)]">
            Add Navigation Item
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Label *</label>
              <input
                required
                placeholder="e.g. About Us"
                className="mrc-input !min-h-[40px]"
                value={newNavDraft.label}
                onChange={(e) => setNewNavDraft({ ...newNavDraft, label: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quick Page Target</label>
              <select
                className="mrc-input !min-h-[40px]"
                value={TARGET_PAGE_OPTIONS.some((o) => o.url === newNavDraft.url) ? newNavDraft.url : '__custom'}
                onChange={(e) => {
                  if (e.target.value !== '__custom') {
                    const match = TARGET_PAGE_OPTIONS.find((o) => o.url === e.target.value);
                    setNewNavDraft({
                      ...newNavDraft,
                      url: e.target.value,
                      label: newNavDraft.label || match?.label || '',
                    });
                  }
                }}
              >
                {TARGET_PAGE_OPTIONS.map((opt) => (
                  <option key={opt.url} value={opt.url}>
                    {opt.label} ({opt.url})
                  </option>
                ))}
                <option value="__custom">Custom URL...</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Link / Path *</label>
              <input
                required
                placeholder="/page or https://..."
                className="mrc-input !min-h-[40px]"
                value={newNavDraft.url}
                onChange={(e) => setNewNavDraft({ ...newNavDraft, url: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Location</label>
              <select
                className="mrc-input !min-h-[40px]"
                value={newNavDraft.location}
                onChange={(e) =>
                  setNewNavDraft({
                    ...newNavDraft,
                    location: e.target.value as NavigationItem['location'],
                    parentId: '',
                  })
                }
              >
                {NAV_LOCATIONS.map((loc) => (
                  <option key={loc.key} value={loc.key}>
                    {loc.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
              {newNavDraft.location === 'HEADER' && (
                <div className="flex items-center gap-2">
                  <label className="text-[var(--color-text-secondary)]">Parent Group:</label>
                  <select
                    className="mrc-input !min-h-[34px] !py-1 !px-2 !w-auto !text-xs"
                    value={newNavDraft.parentId}
                    onChange={(e) => setNewNavDraft({ ...newNavDraft, parentId: e.target.value })}
                  >
                    <option value="">Top-level</option>
                    {headerTopLevelOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        Under &ldquo;{opt.label}&rdquo;
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {newNavDraft.location === 'HEADER' && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newNavDraft.isCta}
                    onChange={(e) => setNewNavDraft({ ...newNavDraft, isCta: e.target.checked })}
                    className="accent-[var(--color-navy)]"
                  />
                  CTA Button
                </label>
              )}
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newNavDraft.openInNewTab}
                  onChange={(e) => setNewNavDraft({ ...newNavDraft, openInNewTab: e.target.checked })}
                  className="accent-[var(--color-navy)]"
                />
                New Tab
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newNavDraft.visible}
                  onChange={(e) => setNewNavDraft({ ...newNavDraft, visible: e.target.checked })}
                  className="accent-[var(--color-navy)]"
                />
                Visible
              </label>
            </div>
            <button type="submit" className="btn-secondary !min-h-[38px] !py-1.5 !px-4 !text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Item</span>
            </button>
          </div>
        </form>
      )}

      {NAV_LOCATIONS.map(({ key, title, hint }) => {
        const groupItems = navItems
          .filter((i) => i.location === key)
          .sort((a, b) => a.displayOrder - b.displayOrder);

        return (
          <section
            key={key}
            className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px] overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[var(--color-surface-alt)] border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg text-[var(--color-ink)]">{title}</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">{hint}</p>
              </div>
              <span className="text-xs font-semibold text-[var(--color-text-muted)] tabular-nums">
                {groupItems.length} item{groupItems.length === 1 ? '' : 's'}
              </span>
            </div>

            {groupItems.length === 0 ? (
              <p className="p-5 text-sm text-[var(--color-text-muted)]">No links configured for this area.</p>
            ) : (
              <div className="divide-y divide-[var(--color-border)]">
                {groupItems.map((item, idx) => (
                  <div key={item.id} className="p-4 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div className="md:col-span-3">
                        <label className="sr-only">Label</label>
                        <input
                          disabled={!canEdit}
                          className="mrc-input !min-h-[38px] !text-sm"
                          value={item.label}
                          placeholder="Label"
                          onChange={(e) =>
                            setNavItems((prev) => updateNavItem(prev, item.id, { label: e.target.value }))
                          }
                        />
                      </div>
                      <div className="md:col-span-3">
                        <label className="sr-only">URL</label>
                        <input
                          disabled={!canEdit}
                          className="mrc-input !min-h-[38px] !text-sm"
                          value={item.url}
                          placeholder="/path or https://..."
                          onChange={(e) =>
                            setNavItems((prev) => updateNavItem(prev, item.id, { url: e.target.value }))
                          }
                        />
                      </div>
                      <div className="md:col-span-3">
                        {key === 'HEADER' ? (
                          <select
                            disabled={!canEdit || item.isCta}
                            className="mrc-input !min-h-[38px] !text-xs"
                            value={item.parentId || ''}
                            onChange={(e) =>
                              setNavItems((prev) =>
                                updateNavItem(prev, item.id, { parentId: e.target.value || undefined })
                              )
                            }
                          >
                            <option value="">Top-level link</option>
                            {headerTopLevelOptions
                              .filter((opt) => opt.id !== item.id)
                              .map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  Child of: {opt.label}
                                </option>
                              ))}
                          </select>
                        ) : (
                          <span className="text-xs text-[var(--color-text-muted)]">Order #{idx + 1}</span>
                        )}
                      </div>
                      <div className="md:col-span-3 flex items-center justify-end gap-1.5">
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              aria-label={`Move ${item.label} up`}
                              disabled={idx === 0}
                              onClick={() => setNavItems((prev) => moveNavItem(prev, item.id, 'up'))}
                              className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-ink)] disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${item.label} down`}
                              disabled={idx === groupItems.length - 1}
                              onClick={() => setNavItems((prev) => moveNavItem(prev, item.id, 'down'))}
                              className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-ink)] disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${item.label}`}
                              onClick={() => setNavItems((prev) => removeNavItem(prev, item.id))}
                              className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-text-muted)] hover:bg-[#FBF1F0] hover:text-[#C93E3C] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-text-secondary)]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={item.visible}
                          onChange={(e) =>
                            setNavItems((prev) => updateNavItem(prev, item.id, { visible: e.target.checked }))
                          }
                          className="accent-[var(--color-navy)]"
                        />
                        Visible
                      </label>
                      {key === 'HEADER' && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={Boolean(item.isCta)}
                            onChange={(e) =>
                              setNavItems((prev) =>
                                updateNavItem(prev, item.id, {
                                  isCta: e.target.checked,
                                  parentId: e.target.checked ? undefined : item.parentId,
                                })
                              )
                            }
                            className="accent-[var(--color-navy)]"
                          />
                          Primary CTA Button
                        </label>
                      )}
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={Boolean(item.openInNewTab)}
                          onChange={(e) =>
                            setNavItems((prev) => updateNavItem(prev, item.id, { openInNewTab: e.target.checked }))
                          }
                          className="accent-[var(--color-navy)]"
                        />
                        Open in new tab
                      </label>
                      {key === 'HEADER' && item.parentId && (
                        <input
                          disabled={!canEdit}
                          placeholder="Short dropdown description (optional)"
                          className="mrc-input !min-h-[30px] !py-1 !px-2 !text-xs flex-1 min-w-[200px]"
                          value={item.description || ''}
                          onChange={(e) =>
                            setNavItems((prev) => updateNavItem(prev, item.id, { description: e.target.value }))
                          }
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
};
