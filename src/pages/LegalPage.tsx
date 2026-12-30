import React, { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { safeExternalHref } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { NotFoundPage } from './NotFoundPage.tsx';

interface LegalPageProps {
  slug?: 'privacy-policy' | 'terms-and-conditions';
}

export const LegalPage: React.FC<LegalPageProps> = ({ slug: propSlug }) => {
  const params = useParams<{ slug?: string }>();
  const resolvedSlug = propSlug || params.slug || '';
  const { bootstrap, loading } = useApp();
  const page = bootstrap?.pages[resolvedSlug];
  const isLegal = resolvedSlug === 'privacy-policy' || resolvedSlug === 'terms-and-conditions';

  const fallbackTitle =
    resolvedSlug === 'privacy-policy'
      ? 'Privacy Policy'
      : resolvedSlug === 'terms-and-conditions'
        ? 'Terms and Conditions'
        : page?.title || 'Page';

  useEffect(() => {
    const title =
      page?.seoTitle || `${page?.title || fallbackTitle} | ${bootstrap?.settings.companyName || 'MRC International'}`;
    document.title = title;

    const desc = page?.seoDescription || bootstrap?.settings.defaultSeoDescription || '';
    if (desc) {
      let metaDesc = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.name = 'description';
        document.head.appendChild(metaDesc);
      }
      metaDesc.content = desc;
    }

    const baseUrl = (bootstrap?.settings.canonicalBaseUrl || '').replace(/\/$/, '');
    if (baseUrl) {
      const pathPart = isLegal ? `/${resolvedSlug}` : `/pages/${resolvedSlug}`;
      let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonical) {
        canonical = document.createElement('link');
        canonical.rel = 'canonical';
        document.head.appendChild(canonical);
      }
      canonical.href = `${baseUrl}${pathPart}`;
    }
  }, [
    page?.seoTitle,
    page?.seoDescription,
    page?.title,
    fallbackTitle,
    bootstrap?.settings.companyName,
    bootstrap?.settings.defaultSeoDescription,
    bootstrap?.settings.canonicalBaseUrl,
    isLegal,
    resolvedSlug,
  ]);

  if (!loading && !page && !isLegal) {
    return <NotFoundPage />;
  }

  return (
    <main className="pt-[72px] min-h-screen bg-transparent">
      <section className="bg-[var(--color-surface-alt)] border-b border-[var(--color-border)] py-8 sm:py-10">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-10">
          <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-[var(--color-text-secondary)] mb-4 flex items-center gap-2">
            <Link to="/" className="hover:text-[var(--color-ink)]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[var(--color-ink)] font-medium">{page?.title || fallbackTitle}</span>
          </nav>
          <h1 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] text-[var(--color-ink)] font-medium">
            {page?.title || fallbackTitle}
          </h1>
          {page?.updatedAt && (
            <p className="mt-2 text-xs text-[var(--color-text-muted)]">
              Last updated: {new Date(page.updatedAt).toLocaleDateString()}
            </p>
          )}
        </div>
      </section>

      <section className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-10 py-14 space-y-10">
        {(page?.sections || []).map((section) => (
          <article key={section.id} className="pb-8 border-b border-[var(--color-border)] last:border-b-0 space-y-4">
            {section.label && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-gold)]">
                {section.label}
              </p>
            )}
            {section.title && (
              <h2 className="font-display text-2xl text-[var(--color-ink)] font-medium">{section.title}</h2>
            )}
            {section.subtitle && (
              <p className="text-base font-medium text-[var(--color-text-secondary)]">{section.subtitle}</p>
            )}
            {section.imageUrl && (
              <SafeImage
                src={section.imageUrl}
                alt={section.title || page?.title || ''}
                className="w-full max-h-[420px] object-cover rounded-[10px] border border-[var(--color-border)]"
              />
            )}
            {section.body && (
              <p className="text-[1rem] leading-[1.75] text-[var(--color-text-secondary)] whitespace-pre-line">
                {section.body}
              </p>
            )}
            {section.secondaryBody && (
              <p className="text-[0.95rem] leading-[1.7] text-[var(--color-text-secondary)] whitespace-pre-line">
                {section.secondaryBody}
              </p>
            )}
            {(section.ctaLabel && section.ctaLink) && (
              <div className="pt-2">
                {section.ctaLink.startsWith('/') ? (
                  <Link to={section.ctaLink} className="btn-primary !min-h-[40px] !py-2 !px-5 !text-sm">
                    {section.ctaLabel}
                  </Link>
                ) : (
                  <a
                    href={safeExternalHref(section.ctaLink)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary !min-h-[40px] !py-2 !px-5 !text-sm"
                  >
                    {section.ctaLabel}
                  </a>
                )}
              </div>
            )}
          </article>
        ))}
      </section>
    </main>
  );
};
