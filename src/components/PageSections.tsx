import React from 'react';
import { Link } from 'react-router-dom';
import type { PageSection } from '../../shared/types.ts';
import { safeExternalHref } from '../lib/api.ts';
import { SafeImage } from './SafeImage.tsx';

function CtaLink({ label, href, primary = false }: { label?: string; href?: string; primary?: boolean }) {
  if (!label || !href) return null;
  const className = primary ? 'btn-primary' : 'btn-secondary';
  if (href.startsWith('/')) {
    return (
      <Link to={href} className={className}>
        {label}
      </Link>
    );
  }
  return (
    <a href={safeExternalHref(href)} target="_blank" rel="noopener noreferrer" className={className}>
      {label}
    </a>
  );
}

function SectionHeader({ section }: { section: PageSection }) {
  return (
    <div className={`max-w-[760px] ${section.align === 'center' ? 'mx-auto text-center' : ''}`}>
      {section.label && (
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-gold)]">
          {section.label}
        </p>
      )}
      {section.title && (
        <h2 className="mt-3 font-display text-[clamp(1.8rem,3vw,2.8rem)] leading-[1.12] text-[var(--color-ink)] font-medium">
          {section.title}
        </h2>
      )}
      {section.subtitle && (
        <p className="mt-4 text-[1rem] leading-[1.7] text-[var(--color-text-secondary)] whitespace-pre-line">
          {section.subtitle}
        </p>
      )}
    </div>
  );
}

function TextSection({ section }: { section: PageSection }) {
  return (
    <div className={`space-y-5 ${section.align === 'center' ? 'text-center' : ''}`}>
      <SectionHeader section={section} />
      {section.body && (
        <div className="text-[1rem] leading-[1.75] text-[var(--color-text-secondary)] whitespace-pre-line">
          {section.body}
        </div>
      )}
      {section.secondaryBody && (
        <div className="text-[0.95rem] leading-[1.7] text-[var(--color-text-secondary)] whitespace-pre-line">
          {section.secondaryBody}
        </div>
      )}
      {(section.ctaLabel || section.secondaryCtaLabel) && (
        <div className={`flex flex-wrap items-center gap-3 pt-2 ${section.align === 'center' ? 'justify-center' : ''}`}>
          <CtaLink label={section.ctaLabel} href={section.ctaLink} primary />
          <CtaLink label={section.secondaryCtaLabel} href={section.secondaryCtaLink} />
        </div>
      )}
    </div>
  );
}

function HeroSection({ section }: { section: PageSection }) {
  return (
    <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
      <div className={section.align === 'center' ? 'text-center' : ''}>
        <SectionHeader section={section} />
        {section.body && (
          <p className="mt-6 max-w-[620px] text-[1.02rem] leading-[1.75] text-[var(--color-text-secondary)] whitespace-pre-line">
            {section.body}
          </p>
        )}
        {section.secondaryBody && (
          <p className="mt-4 max-w-[620px] text-[0.96rem] leading-[1.7] text-[var(--color-text-secondary)] whitespace-pre-line">
            {section.secondaryBody}
          </p>
        )}
        {(section.ctaLabel || section.secondaryCtaLabel) && (
          <div className={`mt-8 flex flex-wrap items-center gap-3 ${section.align === 'center' ? 'justify-center' : ''}`}>
            <CtaLink label={section.ctaLabel} href={section.ctaLink} primary />
            <CtaLink label={section.secondaryCtaLabel} href={section.secondaryCtaLink} />
          </div>
        )}
      </div>
      {section.imageUrl && (
        <SafeImage
          src={section.imageUrl}
          alt={section.title || section.label || 'Page visual'}
          className="w-full aspect-[4/3] object-cover rounded-[8px] border border-[var(--color-border)]"
        />
      )}
    </div>
  );
}

function MediaTextSection({ section }: { section: PageSection }) {
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
      {section.imageUrl && (
        <SafeImage
          src={section.imageUrl}
          alt={section.title || section.label || 'Section visual'}
          className="w-full aspect-[4/3] object-cover rounded-[8px] border border-[var(--color-border)]"
        />
      )}
      <TextSection section={{ ...section, align: section.align || 'left' }} />
    </div>
  );
}

function CardsSection({ section }: { section: PageSection }) {
  const items = (section.items || []).filter((item) => item.visible !== false);
  const columns = section.columns || 3;
  return (
    <div className={section.align === 'center' ? 'text-center' : ''}>
      <SectionHeader section={section} />
      {items.length > 0 && (
        <div
          className={`mt-10 grid gap-5 ${
            columns === 1
              ? 'grid-cols-1'
              : columns === 2
                ? 'md:grid-cols-2'
                : columns === 4
                  ? 'md:grid-cols-2 xl:grid-cols-4'
                  : 'md:grid-cols-2 xl:grid-cols-3'
          }`}
        >
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
            >
              {item.imageUrl && (
                <SafeImage
                  src={item.imageUrl}
                  alt={item.title}
                  className="mb-5 aspect-[16/10] w-full rounded-[6px] object-cover"
                />
              )}
              {item.title && <h3 className="font-display text-xl text-[var(--color-ink)] font-medium">{item.title}</h3>}
              {item.body && (
                <p className="mt-3 text-[0.95rem] leading-[1.7] text-[var(--color-text-secondary)] whitespace-pre-line">
                  {item.body}
                </p>
              )}
              {item.detail && <p className="mt-3 text-sm text-[var(--color-text-muted)]">{item.detail}</p>}
              {(item.ctaLabel || item.ctaLink) && (
                <div className="mt-5">
                  <CtaLink label={item.ctaLabel} href={item.ctaLink} primary={false} />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function GallerySection({ section }: { section: PageSection }) {
  const items = (section.items || []).filter((item) => item.visible !== false && item.imageUrl);
  return (
    <div>
      <SectionHeader section={section} />
      {items.length > 0 && (
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <figure key={item.id} className="overflow-hidden rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface)]">
              <SafeImage src={item.imageUrl} alt={item.title || 'Gallery image'} className="aspect-[4/3] w-full object-cover" />
              {(item.title || item.body) && (
                <figcaption className="p-4">
                  {item.title && <p className="font-semibold text-[var(--color-ink)]">{item.title}</p>}
                  {item.body && <p className="mt-1 text-sm text-[var(--color-text-secondary)]">{item.body}</p>}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}

function CtaBandSection({ section }: { section: PageSection }) {
  return (
    <div className="rounded-[10px] border border-[var(--color-border)] bg-[var(--color-surface-alt)] px-6 py-10 sm:px-10">
      <div className={section.align === 'center' ? 'text-center' : ''}>
        {section.label && <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-gold)]">{section.label}</p>}
        {section.title && <h2 className="mt-3 font-display text-[clamp(1.8rem,3vw,2.7rem)] text-[var(--color-ink)] font-medium">{section.title}</h2>}
        {section.body && <p className="mx-auto mt-4 max-w-[680px] text-[1rem] leading-[1.75] text-[var(--color-text-secondary)] whitespace-pre-line">{section.body}</p>}
        {(section.ctaLabel || section.secondaryCtaLabel) && (
          <div className={`mt-8 flex flex-wrap items-center gap-3 ${section.align === 'center' ? 'justify-center' : ''}`}>
            <CtaLink label={section.ctaLabel} href={section.ctaLink} primary />
            <CtaLink label={section.secondaryCtaLabel} href={section.secondaryCtaLink} />
          </div>
        )}
      </div>
    </div>
  );
}

function StatsSection({ section }: { section: PageSection }) {
  const items = (section.items || []).filter((item) => item.visible !== false);
  return (
    <div>
      <SectionHeader section={section} />
      {items.length > 0 && (
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => (
            <div key={item.id} className="rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              {(item.value || item.suffix) && (
                <p className="font-display text-3xl text-[var(--color-ink)] font-medium">
                  {item.value}
                  {item.suffix}
                </p>
              )}
              {item.title && <p className="mt-3 text-sm font-semibold text-[var(--color-text-secondary)]">{item.title}</p>}
              {item.body && <p className="mt-2 text-sm leading-[1.65] text-[var(--color-text-muted)]">{item.body}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const PageSections: React.FC<{ sections: PageSection[] }> = ({ sections }) => {
  const visible = [...sections]
    .filter((section) => section.visible !== false)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  if (visible.length === 0) return null;

  return (
    <div className="space-y-14">
      {visible.map((section) => {
        const type = section.type || (section.items?.length ? 'cards' : 'text');
        const backgroundClass =
          section.background === 'surface'
            ? 'bg-[var(--color-surface)]'
            : section.background === 'dark'
              ? 'bg-[var(--color-ink)] text-[var(--color-bg)]'
              : '';
        return (
          <section key={section.id} className={`rounded-[10px] px-2 py-8 sm:px-4 ${backgroundClass}`}>
            {type === 'hero' && <HeroSection section={section} />}
            {type === 'media_text' && <MediaTextSection section={section} />}
            {type === 'cards' && <CardsSection section={section} />}
            {type === 'gallery' && <GallerySection section={section} />}
            {type === 'cta_band' && <CtaBandSection section={section} />}
            {type === 'stats' && <StatsSection section={section} />}
            {type === 'text' && <TextSection section={section} />}
          </section>
        );
      })}
    </div>
  );
};
