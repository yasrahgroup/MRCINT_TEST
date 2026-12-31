import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  AVAILABLE_ICON_NAMES,
  DEFAULT_CORE_PILLARS,
  DEFAULT_HOME_METRICS,
  DEFAULT_PARTNERS_COPY,
  DEFAULT_PARTNERSHIPS,
  DEFAULT_PARTNER_BRANDS,
  DEFAULT_PURPOSE_CARDS,
  DEFAULT_SITE_UI_COPY,
  DEFAULT_THEME_SETTINGS,
  DEFAULT_WHY_CHOOSE_COPY,
  PARTNER_WORDMARK_KEYS,
  resolveCorePillars,
  resolveHomeMetrics,
  resolvePartnerBrands,
  resolvePartnerships,
  resolvePurposeCards,
  resolveSiteUiCopy,
} from '../../../shared/defaults.ts';
import type {
  CorePillarItem,
  HomeMetricItem,
  LiveMetricSource,
  PartnerBrandItem,
  PartnershipItem,
  PurposeCardItem,
  SiteUiCopy,
  WebsiteSettings,
} from '../../../shared/types.ts';
import { apiRequest } from '../../lib/api.ts';

interface SiteContentManagerProps {
  token: string;
  canEdit: boolean;
  onNotify: (msg: string) => void;
  onPublicChanged: () => void;
}

type SectionTab = 'home-blocks' | 'why-choose-us' | 'partners' | 'ui-copy';
type UiCopyGroupKey = keyof SiteUiCopy;

const UI_COPY_GROUPS: Array<{ key: UiCopyGroupKey; label: string; hint: string }> = [
  { key: 'home', label: 'Homepage Labels', hint: 'Image alt text and micro-labels on Home.' },
  { key: 'footer', label: 'Footer Blocks', hint: 'Contact block headings and action link labels.' },
  { key: 'quickConnectUi', label: 'Quick Connect UI', hint: 'Placeholder and button labels in chat widget.' },
  { key: 'services', label: 'Services Page', hint: 'Breadcrumb, headings, and fallback hero copy.' },
  { key: 'catalogue', label: 'Products Catalogue', hint: 'Search, filter, sort, card buttons, and empty state.' },
  { key: 'productDetail', label: 'Product Detail', hint: 'Spec headings, buttons, and quotation notice.' },
  { key: 'forms', label: 'Enquiry & RFQ Forms', hint: 'Headings, placeholders, labels, and privacy text.' },
  { key: 'quoteList', label: 'Quote List Page', hint: 'Page header, empty state, and action buttons.' },
  { key: 'quoteDrawer', label: 'Quote Drawer', hint: 'Slide-over quote cart copy and buttons.' },
  { key: 'confirmation', label: 'Confirmation Page', hint: 'Thank-you badges, messages, and buttons.' },
  { key: 'notFound', label: '404 Not Found Page', hint: 'Error code, heading, body, and links.' },
  { key: 'common', label: 'Shared & Navigation', hint: 'Shared labels, legal titles, and navigation aria text.' },
];

function humanizeKey(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

function moveItem<T>(list: T[], index: number, direction: 'up' | 'down'): T[] {
  const nextIndex = direction === 'up' ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= list.length) return list;
  const copy = [...list];
  const [moved] = copy.splice(index, 1);
  copy.splice(nextIndex, 0, moved);
  return copy;
}

export const SiteContentManager: React.FC<SiteContentManagerProps> = ({
  token,
  canEdit,
  onNotify,
  onPublicChanged,
}) => {
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [activeSection, setActiveSection] = useState<SectionTab>('home-blocks');
  const [activeCopyGroup, setActiveCopyGroup] = useState<UiCopyGroupKey>('home');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ settings: WebsiteSettings }>('/api/admin/settings', { token });
      const s = res.settings;
      setSettings({
        ...s,
        partnersEyebrow: s.partnersEyebrow ?? DEFAULT_PARTNERS_COPY.eyebrow,
        partnersHeadline: s.partnersHeadline ?? DEFAULT_PARTNERS_COPY.headline,
        partnersDescription: s.partnersDescription ?? DEFAULT_PARTNERS_COPY.description,
        partnersEnabled: s.partnersEnabled ?? true,
        partnerBrands: resolvePartnerBrands(s.partnerBrands),
        whyChooseUsEyebrow: s.whyChooseUsEyebrow ?? DEFAULT_WHY_CHOOSE_COPY.eyebrow,
        whyChooseUsHeadline: s.whyChooseUsHeadline ?? DEFAULT_WHY_CHOOSE_COPY.headline,
        whyChooseUsDescription: s.whyChooseUsDescription ?? DEFAULT_WHY_CHOOSE_COPY.description,
        whyChooseUsEnabled: s.whyChooseUsEnabled ?? true,
        purposeCards: resolvePurposeCards(s.purposeCards),
        corePillars: resolveCorePillars(s.corePillars),
        homeMetrics: resolveHomeMetrics(s.homeMetrics),
        partnerships: resolvePartnerships(s.partnerships),
        uiCopy: resolveSiteUiCopy(s.uiCopy),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load site content settings.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ settings: WebsiteSettings }>('/api/admin/settings', {
        method: 'PUT',
        token,
        body: settings,
      });
      setSettings(res.settings);
      onNotify('Homepage modules and site copy published.');
      onPublicChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save site content.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-60 rounded-lg bg-[var(--color-surface-alt)] animate-pulse" />;
  }

  if (!settings) {
    return (
      <div className="p-4 rounded-lg bg-[var(--color-red-tint)] border border-[var(--color-red)] text-sm text-[var(--color-red-ink)]">
        {error || 'Unable to load site content.'}
      </div>
    );
  }

  const metrics = settings.homeMetrics ?? DEFAULT_HOME_METRICS;
  const partnerships = settings.partnerships ?? DEFAULT_PARTNERSHIPS;
  const purposeCards = settings.purposeCards ?? DEFAULT_PURPOSE_CARDS;
  const corePillars = settings.corePillars ?? DEFAULT_CORE_PILLARS;
  const partnerBrands = settings.partnerBrands ?? DEFAULT_PARTNER_BRANDS;
  const uiCopy = settings.uiCopy ?? DEFAULT_SITE_UI_COPY;

  const updateMetrics = (next: HomeMetricItem[]) => setSettings({ ...settings, homeMetrics: next });
  const updatePartnerships = (next: PartnershipItem[]) => setSettings({ ...settings, partnerships: next });
  const updatePurposeCards = (next: PurposeCardItem[]) => setSettings({ ...settings, purposeCards: next });
  const updateCorePillars = (next: CorePillarItem[]) => setSettings({ ...settings, corePillars: next });
  const updatePartnerBrands = (next: PartnerBrandItem[]) => setSettings({ ...settings, partnerBrands: next });

  const updateUiCopyField = (group: UiCopyGroupKey, field: string, value: string) => {
    setSettings({
      ...settings,
      uiCopy: {
        ...uiCopy,
        [group]: {
          ...uiCopy[group],
          [field]: value,
        },
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-[var(--color-ink)] font-medium">
            Homepage &amp; Site Copy
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-1">
            Configure stats, commitments, Why Choose Us cards, partner brands, and every public UI label.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Publishing...' : 'Save & Publish'}</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-[var(--color-red-tint)] border border-[var(--color-red)] text-sm text-[var(--color-red-ink)]">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['home-blocks', 'Metrics & Commitments'],
            ['why-choose-us', 'Why Choose Us'],
            ['partners', 'Partner Brands'],
            ['ui-copy', 'UI Labels & Copy'],
          ] as Array<[SectionTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveSection(id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors ${
              activeSection === id
                ? 'bg-[var(--color-navy)] text-white'
                : 'bg-[var(--color-surface-alt)] text-[var(--color-ink)] border border-[var(--color-border)] hover:bg-[var(--color-navy-tint)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeSection === 'home-blocks' && (
        <div className="space-y-6">
          {/* Homepage Statistics Strip */}
          <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl text-[var(--color-ink)]">Homepage Statistics Strip</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Supports live counts (`products`, `categories`, `services`) and the `&#123;categoryCount&#125;` placeholder in detail copy.
                </p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateMetrics(structuredClone(DEFAULT_HOME_METRICS))}
                    className="btn-secondary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    disabled={metrics.length >= 12}
                    onClick={() =>
                      updateMetrics([
                        ...metrics,
                        {
                          id: `metric-${Date.now().toString(36)}`,
                          value: 10,
                          suffix: '+',
                          label: 'New Metric',
                          detail: 'Add supporting context for this metric.',
                          accentHex: DEFAULT_THEME_SETTINGS.primaryRed,
                          useLiveCount: 'none',
                          visible: true,
                        },
                      ])
                    }
                    className="btn-primary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Metric</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {metrics.map((metric, idx) => (
                <div
                  key={metric.id}
                  className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)]">
                      Metric #{idx + 1} · {metric.label}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Toggle ${metric.label} visibility`}
                          onClick={() => {
                            const next = [...metrics];
                            next[idx] = { ...metric, visible: !metric.visible };
                            updateMetrics(next);
                          }}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          {metric.visible ? <Eye className="w-3.5 h-3.5 text-[var(--color-navy)]" /> : <EyeOff className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${metric.label} up`}
                          disabled={idx === 0}
                          onClick={() => updateMetrics(moveItem(metrics, idx, 'up'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${metric.label} down`}
                          disabled={idx === metrics.length - 1}
                          onClick={() => updateMetrics(moveItem(metrics, idx, 'down'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${metric.label}`}
                          onClick={() => updateMetrics(metrics.filter((_, i) => i !== idx))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-red)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Value</label>
                      <input
                        type="number"
                        min={0}
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px] tabular-nums"
                        value={metric.value}
                        onChange={(e) => {
                          const next = [...metrics];
                          next[idx] = { ...metric, value: Number(e.target.value) || 0 };
                          updateMetrics(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Suffix</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={metric.suffix}
                        placeholder="+"
                        onChange={(e) => {
                          const next = [...metrics];
                          next[idx] = { ...metric, suffix: e.target.value };
                          updateMetrics(next);
                        }}
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">Label</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={metric.label}
                        onChange={(e) => {
                          const next = [...metrics];
                          next[idx] = { ...metric, label: e.target.value };
                          updateMetrics(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Live Count Source</label>
                      <select
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={metric.useLiveCount || 'none'}
                        onChange={(e) => {
                          const next = [...metrics];
                          next[idx] = { ...metric, useLiveCount: e.target.value as LiveMetricSource };
                          updateMetrics(next);
                        }}
                      >
                        <option value="none">Manual value</option>
                        <option value="products">Published products</option>
                        <option value="categories">Published categories</option>
                        <option value="services">Published services</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-9">
                      <label className="block text-[11px] font-semibold mb-1">Supporting Detail</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={metric.detail}
                        onChange={(e) => {
                          const next = [...metrics];
                          next[idx] = { ...metric, detail: e.target.value };
                          updateMetrics(next);
                        }}
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[11px] font-semibold mb-1">Accent Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canEdit}
                          value={metric.accentHex}
                          onChange={(e) => {
                            const next = [...metrics];
                            next[idx] = { ...metric, accentHex: e.target.value };
                            updateMetrics(next);
                          }}
                          className="w-10 h-9 rounded border border-[var(--color-border)] cursor-pointer"
                        />
                        <input
                          disabled={!canEdit}
                          className="mrc-input !min-h-[38px] tabular-nums"
                          value={metric.accentHex}
                          onChange={(e) => {
                            const next = [...metrics];
                            next[idx] = { ...metric, accentHex: e.target.value };
                            updateMetrics(next);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Partnership Commitments */}
          <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl text-[var(--color-ink)]">Partnership Commitments</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  The 3-column commitment strip rendered beneath Who We Are on the homepage.
                </p>
              </div>
              {canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updatePartnerships(structuredClone(DEFAULT_PARTNERSHIPS))}
                    className="btn-secondary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    disabled={partnerships.length >= 12}
                    onClick={() =>
                      updatePartnerships([
                        ...partnerships,
                        {
                          id: `partnership-${Date.now().toString(36)}`,
                          index: String(partnerships.length + 1).padStart(2, '0'),
                          title: 'New Commitment',
                          body: 'Describe how MRC supports industrial partners.',
                          visible: true,
                        },
                      ])
                    }
                    className="btn-primary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Commitment</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {partnerships.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)]">
                      {item.index} · {item.title}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Toggle ${item.title} visibility`}
                          onClick={() => {
                            const next = [...partnerships];
                            next[idx] = { ...item, visible: !item.visible };
                            updatePartnerships(next);
                          }}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          {item.visible ? <Eye className="w-3.5 h-3.5 text-[var(--color-navy)]" /> : <EyeOff className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${item.title} up`}
                          disabled={idx === 0}
                          onClick={() => updatePartnerships(moveItem(partnerships, idx, 'up'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${item.title} down`}
                          disabled={idx === partnerships.length - 1}
                          onClick={() => updatePartnerships(moveItem(partnerships, idx, 'down'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${item.title}`}
                          onClick={() => updatePartnerships(partnerships.filter((_, i) => i !== idx))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-red)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">Index</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px] tabular-nums"
                        value={item.index}
                        onChange={(e) => {
                          const next = [...partnerships];
                          next[idx] = { ...item, index: e.target.value };
                          updatePartnerships(next);
                        }}
                      />
                    </div>
                    <div className="sm:col-span-10">
                      <label className="block text-[11px] font-semibold mb-1">Title</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={item.title}
                        onChange={(e) => {
                          const next = [...partnerships];
                          next[idx] = { ...item, title: e.target.value };
                          updatePartnerships(next);
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Description</label>
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      className="mrc-input"
                      value={item.body}
                      onChange={(e) => {
                        const next = [...partnerships];
                        next[idx] = { ...item, body: e.target.value };
                        updatePartnerships(next);
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeSection === 'why-choose-us' && (
        <div className="space-y-6">
          <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl text-[var(--color-ink)]">Section Header &amp; Visibility</h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={settings.whyChooseUsEnabled ?? true}
                  onChange={(e) => setSettings({ ...settings, whyChooseUsEnabled: e.target.checked })}
                  className="accent-[var(--color-navy)]"
                />
                Show Why Choose Us section
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Eyebrow</label>
                <input
                  disabled={!canEdit}
                  className="mrc-input"
                  value={settings.whyChooseUsEyebrow || ''}
                  onChange={(e) => setSettings({ ...settings, whyChooseUsEyebrow: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Headline</label>
                <input
                  disabled={!canEdit}
                  className="mrc-input"
                  value={settings.whyChooseUsHeadline || ''}
                  onChange={(e) => setSettings({ ...settings, whyChooseUsHeadline: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  className="mrc-input"
                  value={settings.whyChooseUsDescription || ''}
                  onChange={(e) => setSettings({ ...settings, whyChooseUsDescription: e.target.value })}
                />
              </div>
            </div>
          </section>

          {/* Purpose Cards */}
          <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl text-[var(--color-ink)]">Purpose Statement Cards</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Mission, reliability, and partnership cards displayed above the pillars matrix.
                </p>
              </div>
              {canEdit && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updatePurposeCards(structuredClone(DEFAULT_PURPOSE_CARDS))}
                    className="btn-secondary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    disabled={purposeCards.length >= 12}
                    onClick={() =>
                      updatePurposeCards([
                        ...purposeCards,
                        {
                          id: `purpose-${Date.now().toString(36)}`,
                          index: String(purposeCards.length + 1).padStart(2, '0'),
                          title: 'New Statement',
                          tag: 'Value Tag',
                          quote: 'Add your statement quote.',
                          accentHex: DEFAULT_THEME_SETTINGS.primaryRed,
                          iconName: 'Layers',
                          visible: true,
                        },
                      ])
                    }
                    className="btn-primary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Card</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {purposeCards.map((card, idx) => (
                <div
                  key={card.id}
                  className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)]">
                      {card.index} · {card.title}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Toggle ${card.title} visibility`}
                          onClick={() => {
                            const next = [...purposeCards];
                            next[idx] = { ...card, visible: !card.visible };
                            updatePurposeCards(next);
                          }}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          {card.visible ? <Eye className="w-3.5 h-3.5 text-[var(--color-navy)]" /> : <EyeOff className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${card.title} up`}
                          disabled={idx === 0}
                          onClick={() => updatePurposeCards(moveItem(purposeCards, idx, 'up'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${card.title} down`}
                          disabled={idx === purposeCards.length - 1}
                          onClick={() => updatePurposeCards(moveItem(purposeCards, idx, 'down'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${card.title}`}
                          onClick={() => updatePurposeCards(purposeCards.filter((_, i) => i !== idx))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-red)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Index</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={card.index}
                        onChange={(e) => {
                          const next = [...purposeCards];
                          next[idx] = { ...card, index: e.target.value };
                          updatePurposeCards(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Title</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={card.title}
                        onChange={(e) => {
                          const next = [...purposeCards];
                          next[idx] = { ...card, title: e.target.value };
                          updatePurposeCards(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Tag</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={card.tag}
                        onChange={(e) => {
                          const next = [...purposeCards];
                          next[idx] = { ...card, tag: e.target.value };
                          updatePurposeCards(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Icon</label>
                      <select
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={card.iconName}
                        onChange={(e) => {
                          const next = [...purposeCards];
                          next[idx] = { ...card, iconName: e.target.value };
                          updatePurposeCards(next);
                        }}
                      >
                        {AVAILABLE_ICON_NAMES.map((icon) => (
                          <option key={icon} value={icon}>
                            {icon}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Accent Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canEdit}
                          value={card.accentHex}
                          onChange={(e) => {
                            const next = [...purposeCards];
                            next[idx] = { ...card, accentHex: e.target.value };
                            updatePurposeCards(next);
                          }}
                          className="w-10 h-9 rounded border border-[var(--color-border)] cursor-pointer"
                        />
                        <input
                          disabled={!canEdit}
                          className="mrc-input !min-h-[38px] tabular-nums"
                          value={card.accentHex}
                          onChange={(e) => {
                            const next = [...purposeCards];
                            next[idx] = { ...card, accentHex: e.target.value };
                            updatePurposeCards(next);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Quote Copy</label>
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      className="mrc-input"
                      value={card.quote}
                      onChange={(e) => {
                        const next = [...purposeCards];
                        next[idx] = { ...card, quote: e.target.value };
                        updatePurposeCards(next);
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Core Pillars */}
          <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl text-[var(--color-ink)]">Core Pillars Matrix</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Interactive pillars and spotlight panel bullet points (one bullet point per line).
                </p>
              </div>
              {canEdit && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateCorePillars(structuredClone(DEFAULT_CORE_PILLARS))}
                    className="btn-secondary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    disabled={corePillars.length >= 12}
                    onClick={() =>
                      updateCorePillars([
                        ...corePillars,
                        {
                          id: `pillar-${Date.now().toString(36)}`,
                          number: String(corePillars.length + 1).padStart(2, '0'),
                          label: 'New Pillar',
                          headline: 'New Pillar Headline',
                          description: 'Describe this core strength.',
                          points: ['Key benefit 1', 'Key benefit 2'],
                          accentHex: DEFAULT_THEME_SETTINGS.primaryRed,
                          iconName: 'Award',
                          visible: true,
                        },
                      ])
                    }
                    className="btn-primary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Pillar</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {corePillars.map((pillar, idx) => (
                <div
                  key={pillar.id}
                  className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)]">
                      {pillar.number} · {pillar.label}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Toggle ${pillar.label} visibility`}
                          onClick={() => {
                            const next = [...corePillars];
                            next[idx] = { ...pillar, visible: !pillar.visible };
                            updateCorePillars(next);
                          }}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          {pillar.visible ? <Eye className="w-3.5 h-3.5 text-[var(--color-navy)]" /> : <EyeOff className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${pillar.label} up`}
                          disabled={idx === 0}
                          onClick={() => updateCorePillars(moveItem(corePillars, idx, 'up'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${pillar.label} down`}
                          disabled={idx === corePillars.length - 1}
                          onClick={() => updateCorePillars(moveItem(corePillars, idx, 'down'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${pillar.label}`}
                          onClick={() => updateCorePillars(corePillars.filter((_, i) => i !== idx))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-red)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Number</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={pillar.number}
                        onChange={(e) => {
                          const next = [...corePillars];
                          next[idx] = { ...pillar, number: e.target.value };
                          updateCorePillars(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Short Label</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={pillar.label}
                        onChange={(e) => {
                          const next = [...corePillars];
                          next[idx] = { ...pillar, label: e.target.value };
                          updateCorePillars(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Icon</label>
                      <select
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={pillar.iconName}
                        onChange={(e) => {
                          const next = [...corePillars];
                          next[idx] = { ...pillar, iconName: e.target.value };
                          updateCorePillars(next);
                        }}
                      >
                        {AVAILABLE_ICON_NAMES.map((icon) => (
                          <option key={icon} value={icon}>
                            {icon}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-semibold mb-1">Accent Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canEdit}
                          value={pillar.accentHex}
                          onChange={(e) => {
                            const next = [...corePillars];
                            next[idx] = { ...pillar, accentHex: e.target.value };
                            updateCorePillars(next);
                          }}
                          className="w-10 h-9 rounded border border-[var(--color-border)] cursor-pointer"
                        />
                        <input
                          disabled={!canEdit}
                          className="mrc-input !min-h-[38px] tabular-nums"
                          value={pillar.accentHex}
                          onChange={(e) => {
                            const next = [...corePillars];
                            next[idx] = { ...pillar, accentHex: e.target.value };
                            updateCorePillars(next);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Spotlight Headline</label>
                    <input
                      disabled={!canEdit}
                      className="mrc-input !min-h-[38px]"
                      value={pillar.headline}
                      onChange={(e) => {
                        const next = [...corePillars];
                        next[idx] = { ...pillar, headline: e.target.value };
                        updateCorePillars(next);
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Description</label>
                      <textarea
                        rows={3}
                        disabled={!canEdit}
                        className="mrc-input"
                        value={pillar.description}
                        onChange={(e) => {
                          const next = [...corePillars];
                          next[idx] = { ...pillar, description: e.target.value };
                          updateCorePillars(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">
                        Bullet Points (one per line, max 8)
                      </label>
                      <textarea
                        rows={3}
                        disabled={!canEdit}
                        className="mrc-input"
                        value={pillar.points.join('\n')}
                        onChange={(e) => {
                          const next = [...corePillars];
                          next[idx] = {
                            ...pillar,
                            points: e.target.value
                              .split('\n')
                              .map((line) => line.trim())
                              .filter(Boolean)
                              .slice(0, 8),
                          };
                          updateCorePillars(next);
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeSection === 'partners' && (
        <div className="space-y-6">
          <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl text-[var(--color-ink)]">Partner Brands Section</h2>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={settings.partnersEnabled ?? true}
                  onChange={(e) => setSettings({ ...settings, partnersEnabled: e.target.checked })}
                  className="accent-[var(--color-navy)]"
                />
                Show Partner Brands section
              </label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Eyebrow</label>
                <input
                  disabled={!canEdit}
                  className="mrc-input"
                  value={settings.partnersEyebrow || ''}
                  onChange={(e) => setSettings({ ...settings, partnersEyebrow: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Headline</label>
                <input
                  disabled={!canEdit}
                  className="mrc-input"
                  value={settings.partnersHeadline || ''}
                  onChange={(e) => setSettings({ ...settings, partnersHeadline: e.target.value })}
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  className="mrc-input"
                  value={settings.partnersDescription || ''}
                  onChange={(e) => setSettings({ ...settings, partnersDescription: e.target.value })}
                />
              </div>
            </div>
          </section>

          <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl text-[var(--color-ink)]">Partner Brand Cards</h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Use a built-in wordmark or supply a custom logo image URL. Optional website URL wraps the card in a safe external link.
                </p>
              </div>
              {canEdit && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updatePartnerBrands(structuredClone(DEFAULT_PARTNER_BRANDS))}
                    className="btn-secondary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    disabled={partnerBrands.length >= 30}
                    onClick={() =>
                      updatePartnerBrands([
                        ...partnerBrands,
                        {
                          id: `brand-${Date.now().toString(36)}`,
                          name: 'New Partner',
                          categoryLabel: 'Industrial Supply',
                          accentHex: DEFAULT_THEME_SETTINGS.primaryRed,
                          visible: true,
                        },
                      ])
                    }
                    className="btn-primary !min-h-[34px] !py-1 !px-3 !text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Brand</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              {partnerBrands.map((brand, idx) => (
                <div
                  key={brand.id}
                  className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-gold)]">
                      Brand #{idx + 1} · {brand.name}
                    </span>
                    {canEdit && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Toggle ${brand.name} visibility`}
                          onClick={() => {
                            const next = [...partnerBrands];
                            next[idx] = { ...brand, visible: !brand.visible };
                            updatePartnerBrands(next);
                          }}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          {brand.visible ? <Eye className="w-3.5 h-3.5 text-[var(--color-navy)]" /> : <EyeOff className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />}
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${brand.name} up`}
                          disabled={idx === 0}
                          onClick={() => updatePartnerBrands(moveItem(partnerBrands, idx, 'up'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${brand.name} down`}
                          disabled={idx === partnerBrands.length - 1}
                          onClick={() => updatePartnerBrands(moveItem(partnerBrands, idx, 'down'))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center disabled:opacity-35 hover:bg-[var(--color-navy-tint)] cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${brand.name}`}
                          onClick={() => updatePartnerBrands(partnerBrands.filter((_, i) => i !== idx))}
                          className="w-8 h-8 rounded-md border border-[var(--color-border)] inline-flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-red)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Brand Name</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={brand.name}
                        onChange={(e) => {
                          const next = [...partnerBrands];
                          next[idx] = { ...brand, name: e.target.value };
                          updatePartnerBrands(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Category Label</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={brand.categoryLabel}
                        onChange={(e) => {
                          const next = [...partnerBrands];
                          next[idx] = { ...brand, categoryLabel: e.target.value };
                          updatePartnerBrands(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Built-in Wordmark</label>
                      <select
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        value={brand.wordmarkKey || ''}
                        onChange={(e) => {
                          const next = [...partnerBrands];
                          next[idx] = { ...brand, wordmarkKey: e.target.value || undefined };
                          updatePartnerBrands(next);
                        }}
                      >
                        <option value="">None (use logo URL or name)</option>
                        {PARTNER_WORDMARK_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {key}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Accent Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          disabled={!canEdit}
                          value={brand.accentHex}
                          onChange={(e) => {
                            const next = [...partnerBrands];
                            next[idx] = { ...brand, accentHex: e.target.value };
                            updatePartnerBrands(next);
                          }}
                          className="w-10 h-9 rounded border border-[var(--color-border)] cursor-pointer"
                        />
                        <input
                          disabled={!canEdit}
                          className="mrc-input !min-h-[38px] tabular-nums"
                          value={brand.accentHex}
                          onChange={(e) => {
                            const next = [...partnerBrands];
                            next[idx] = { ...brand, accentHex: e.target.value };
                            updatePartnerBrands(next);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Custom Logo Image URL (optional)</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        placeholder="https://... or /assets/..."
                        value={brand.logoImageUrl || ''}
                        onChange={(e) => {
                          const next = [...partnerBrands];
                          next[idx] = { ...brand, logoImageUrl: e.target.value };
                          updatePartnerBrands(next);
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Website URL (optional)</label>
                      <input
                        disabled={!canEdit}
                        className="mrc-input !min-h-[38px]"
                        placeholder="https://..."
                        value={brand.websiteUrl || ''}
                        onChange={(e) => {
                          const next = [...partnerBrands];
                          next[idx] = { ...brand, websiteUrl: e.target.value };
                          updatePartnerBrands(next);
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {activeSection === 'ui-copy' && (
        <section className="p-5 sm:p-6 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface)] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl text-[var(--color-ink)]">Public Site UI Labels &amp; Copy</h2>
              <p className="text-xs text-[var(--color-text-secondary)]">
                Every button label, heading, placeholder, notice, and fallback text across the public website.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() =>
                  setSettings({
                    ...settings,
                    uiCopy: {
                      ...uiCopy,
                      [activeCopyGroup]: { ...DEFAULT_SITE_UI_COPY[activeCopyGroup] },
                    },
                  })
                }
                className="btn-secondary !min-h-[34px] !py-1 !px-3 !text-xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Group</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 border-b border-[var(--color-border)] pb-3">
            {UI_COPY_GROUPS.map((group) => (
              <button
                key={group.key}
                type="button"
                onClick={() => setActiveCopyGroup(group.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  activeCopyGroup === group.key
                    ? 'bg-[var(--color-navy-tint)] text-[var(--color-navy)] border border-[var(--color-navy)]/30'
                    : 'bg-[var(--color-bg)] text-[var(--color-text-secondary)] border border-[var(--color-border)] hover:text-[var(--color-ink)]'
                }`}
              >
                {group.label}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            <p className="text-xs text-[var(--color-text-muted)]">
              {UI_COPY_GROUPS.find((g) => g.key === activeCopyGroup)?.hint}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {Object.entries(uiCopy[activeCopyGroup]).map(([fieldKey, value]) => {
                const isLong = String(value).length > 85 || /Body|Notice|Subtitle|Placeholder|Description/i.test(fieldKey);
                return (
                  <div key={fieldKey} className={isLong ? 'md:col-span-2' : ''}>
                    <label className="block text-xs font-semibold mb-1">{humanizeKey(fieldKey)}</label>
                    {isLong ? (
                      <textarea
                        rows={2}
                        disabled={!canEdit}
                        className="mrc-input"
                        value={value}
                        onChange={(e) => updateUiCopyField(activeCopyGroup, fieldKey, e.target.value)}
                      />
                    ) : (
                      <input
                        disabled={!canEdit}
                        className="mrc-input"
                        value={value}
                        onChange={(e) => updateUiCopyField(activeCopyGroup, fieldKey, e.target.value)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
