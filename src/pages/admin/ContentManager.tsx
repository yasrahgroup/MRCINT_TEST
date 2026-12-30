import React, { useCallback, useEffect, useState } from 'react';
import { History, Plus, Save, Trash2 } from 'lucide-react';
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

  const [banners, setBanners] = useState<BannerSlide[]>([]);
  const [bannerConfig, setBannerConfig] = useState<BannerConfig>({
    autoplay: true,
    intervalMs: 7000,
    pauseOnHover: true,
  });

  const [services, setServices] = useState<ServiceItem[]>([]);
  const [navItems, setNavItems] = useState<NavigationItem[]>([]);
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

  if (loading) return <div className="h-56 rounded-lg bg-[#EDE2D0] animate-pulse" />;

  if (mode === 'pages') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[#282421] font-medium">Website Management</h1>
            <p className="text-sm text-[#645C54] mt-1">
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

        {error && <div className="p-3.5 rounded-lg bg-[#FCE3E1] border border-[#E66B68] text-sm">{error}</div>}

        <div className="flex flex-wrap gap-2">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setActivePageId(p.id);
                setPageDraft(structuredClone(p));
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                p.id === activePageId
                  ? 'bg-[#282421] text-[#FAF7F0]'
                  : 'bg-[#EDE2D0] text-[#282421] hover:bg-[#E8D8BF]'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        {pageDraft && (
          <div className="space-y-6">
            <div className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] grid grid-cols-1 md:grid-cols-2 gap-4">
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
              <div key={sec.id} className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl text-[#282421]">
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
                      className="accent-[#E66B68]"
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

            {/* Revision history */}
            {pageDraft.revisions.length > 0 && (
              <div className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#F3EBDE] space-y-3">
                <h3 className="inline-flex items-center gap-2 font-display text-lg text-[#282421]">
                  <History className="w-4 h-4 text-[#96744A]" />
                  <span>Revision History</span>
                </h3>
                <ul className="space-y-2 text-sm">
                  {pageDraft.revisions.slice(0, 6).map((rev) => (
                    <li key={rev.id} className="flex items-center justify-between border-b border-[#DED3C4] pb-2">
                      <span>
                        {new Date(rev.savedAt).toLocaleString()} · {rev.savedBy} · {rev.note}
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => restoreRevision(rev.id)}
                          className="text-xs font-semibold underline decoration-[#F28B88] underline-offset-4 cursor-pointer"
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
            <h1 className="font-display text-3xl text-[#282421] font-medium">Banner Management</h1>
            <p className="text-sm text-[#645C54] mt-1">Configure homepage hero slides, video banners, and autoplay timing.</p>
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

        {error && <div className="p-3.5 rounded-lg bg-[#FCE3E1] border border-[#E66B68] text-sm">{error}</div>}

        {/* Playback config */}
        <div className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#F3EBDE] flex flex-wrap items-end gap-5">
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={bannerConfig.autoplay}
              onChange={(e) => setBannerConfig({ ...bannerConfig, autoplay: e.target.checked })}
              className="accent-[#E66B68]"
            />
            Autoplay
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={bannerConfig.pauseOnHover}
              onChange={(e) => setBannerConfig({ ...bannerConfig, pauseOnHover: e.target.checked })}
              className="accent-[#E66B68]"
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
          <div key={slide.id} className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl text-[#282421]">Slide {idx + 1}: {slide.label}</h2>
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
                    className="text-xs text-[#756A60] hover:text-[#B42318]"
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

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-[#282421] font-medium">Services Management</h1>
            <p className="text-sm text-[#645C54] mt-1">
              Published services appear automatically in the homepage showcase and Let&apos;s Talk enquiry dropdown.
            </p>
          </div>
        </div>
        {error && <div className="p-3.5 rounded-lg bg-[#FCE3E1] border border-[#E66B68] text-sm">{error}</div>}
        {services.map((srv, idx) => (
          <div key={srv.id} className="p-5 rounded-[10px] border border-[#DED3C4] bg-[#FFFEFA] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl text-[#282421]">
                {srv.numberLabel}. {srv.title}
              </h2>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => saveService(srv)}
                  className="btn-primary !min-h-[38px] !py-1.5 !px-4 !text-xs"
                >
                  Save Service
                </button>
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

  // NAVIGATION
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-[#282421] font-medium">Navigation &amp; Footer Links</h1>
          <p className="text-sm text-[#645C54] mt-1">Manage header dropdown entries and footer navigation links.</p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={async () => {
              await apiRequest('/api/admin/navigation', { method: 'PUT', token, body: { items: navItems } });
              onNotify('Navigation saved.');
              onPublicChanged();
            }}
            className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
          >
            <Save className="w-4 h-4" />
            <span>Save Navigation</span>
          </button>
        )}
      </div>
      <div className="bg-[#FFFEFA] border border-[#DED3C4] rounded-[10px] divide-y divide-[#EDE2D0]">
        {navItems.map((item, idx) => (
          <div key={item.id} className="p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <input
              className="mrc-input md:col-span-3 !min-h-[40px]"
              value={item.label}
              onChange={(e) => {
                const next = [...navItems];
                next[idx] = { ...item, label: e.target.value };
                setNavItems(next);
              }}
            />
            <input
              className="mrc-input md:col-span-4 !min-h-[40px]"
              value={item.url}
              onChange={(e) => {
                const next = [...navItems];
                next[idx] = { ...item, url: e.target.value };
                setNavItems(next);
              }}
            />
            <span className="md:col-span-3 text-xs font-medium text-[#645C54]">{item.location}</span>
            <label className="md:col-span-2 inline-flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={item.visible}
                onChange={(e) => {
                  const next = [...navItems];
                  next[idx] = { ...item, visible: e.target.checked };
                  setNavItems(next);
                }}
                className="accent-[#E66B68]"
              />
              Visible
            </label>
          </div>
        ))}
      </div>
    </div>
  );
};
