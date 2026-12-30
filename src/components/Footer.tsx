import React from 'react';
import { ArrowUp, ArrowUpRight, Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DEFAULT_FOOTER_CREDIT, resolveSiteUiCopy } from '../../shared/defaults.ts';
import { safeExternalHref } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';
import { BrandMark } from './BrandMark.tsx';

export const Footer: React.FC = () => {
  const { bootstrap } = useApp();
  const settings = bootstrap?.settings;
  const year = new Date().getFullYear();
  const footerCopy = resolveSiteUiCopy(settings?.uiCopy).footer;

  const address = settings?.address || 'Suite 208, Ajman Freezone, Ajman – UAE';
  const email = settings?.email || 'info@mrcint.com';
  const mobile = settings?.mobile || '+971 50 550 8798';
  const mobileHref = settings?.mobileHref || 'tel:+971505508798';
  const landline = settings?.landline || '+971 (04) 254 6217';
  const landlineHref = settings?.landlineHref || 'tel:+97142546217';
  const directionsUrl = settings?.directionsUrl;
  const copyrightText = (
    settings?.copyrightText || `All rights reserved © ${year} ${settings?.companyName || 'MRC International FZE'}`
  ).replace(/\{year\}/g, String(year));
  const footerCreditText = settings?.footerCreditText || DEFAULT_FOOTER_CREDIT;
  const footerCompanyLinks = (bootstrap?.navigation || []).filter((n) => n.location === 'FOOTER_COMPANY' && n.visible);
  const footerLegalLinks = (bootstrap?.navigation || []).filter((n) => n.location === 'FOOTER_LEGAL' && n.visible);
  const renderFooterLink = (item: (typeof footerCompanyLinks)[number]) => {
    const isInternal = item.url.startsWith('/') && !item.openInNewTab;
    return isInternal ? (
      <Link
        key={item.id}
        to={item.url}
        className="hover:text-[var(--color-ink)] transition-colors whitespace-nowrap"
      >
        {item.label}
      </Link>
    ) : (
      <a
        key={item.id}
        href={safeExternalHref(item.url)}
        target={item.openInNewTab ? '_blank' : undefined}
        rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
        className="hover:text-[var(--color-ink)] transition-colors whitespace-nowrap"
      >
        {item.label}
      </a>
    );
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="relative bg-[var(--color-footer-bg)] border-t border-[var(--color-border)] text-[var(--color-ink)] overflow-hidden">
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-gradient-to-r from-[var(--color-navy)] via-[var(--color-gold)] to-[#C93E3C]"
      />

      <div className="bg-[var(--color-surface)]/70">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-between gap-4">
          <Link to="/" aria-label={`${bootstrap?.theme.logoText || 'MRC International FZE'} Home`} className="inline-flex items-center">
            <BrandMark compact />
          </Link>

          <button
            type="button"
            onClick={scrollToTop}
            aria-label={footerCopy.backToTop}
            className="group inline-flex items-center gap-2.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-navy)] rounded-full pl-2 pr-0.5 py-0.5"
          >
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)] group-hover:text-[var(--color-navy)] transition-colors">
              {footerCopy.backToTop}
            </span>
            <span className="w-9 h-9 rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] flex items-center justify-center text-[var(--color-ink)] transition-all duration-300 group-hover:border-[var(--color-navy)] group-hover:bg-[var(--color-navy)] group-hover:text-white group-hover:-translate-y-0.5">
              <ArrowUp className="w-3.5 h-3.5 transition-transform duration-300 group-hover:-translate-y-0.5" strokeWidth={2} />
            </span>
          </button>
        </div>
      </div>

      <div className="border-y border-[var(--color-border)] bg-[var(--color-bg)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-[var(--color-border)]">
            <div className="group relative py-5 sm:py-7 pr-4 sm:pr-6 lg:pr-7 flex flex-col justify-between gap-3 sm:gap-4 border-b lg:border-b-0 border-r lg:border-r-0 border-[var(--color-border)]">
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--color-navy)] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[var(--color-navy)]">
                    <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>{footerCopy.headOffice}</span>
                  </span>
                </div>
                <p className="text-[0.8rem] sm:text-[0.9rem] leading-[1.55] sm:leading-[1.6] text-[var(--color-ink)]">{address}</p>
              </div>
              {directionsUrl && (
                <a
                  href={safeExternalHref(directionsUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[var(--color-navy)] hover:text-[#C93E3C] transition-colors w-fit"
                >
                  <span>{footerCopy.getDirections}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <a
              href={`mailto:${email}`}
              className="group relative py-5 sm:py-7 pl-4 sm:pl-6 lg:px-7 flex flex-col justify-between gap-3 sm:gap-4 border-b lg:border-b-0 border-[var(--color-border)] transition-colors hover:bg-[var(--color-surface)]"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--color-gold)] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[#8A6017]">
                    <Mail className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>{footerCopy.emailDesk}</span>
                  </span>
                </div>
                <p className="text-[0.82rem] sm:text-[0.98rem] font-semibold text-[var(--color-ink)] break-all group-hover:text-[var(--color-navy)] transition-colors">
                  {email}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[#8A6017]">
                <span>{footerCopy.sendEmail}</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </a>

            <a
              href={safeExternalHref(mobileHref)}
              className="group relative py-5 sm:py-7 pr-4 sm:pr-6 lg:px-7 flex flex-col justify-between gap-3 sm:gap-4 border-r lg:border-r-0 border-[var(--color-border)] transition-colors hover:bg-[var(--color-surface)]"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[#C93E3C] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[#C93E3C]">
                    <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>{footerCopy.directMobile}</span>
                  </span>
                </div>
                <p className="text-[0.84rem] sm:text-[1rem] font-semibold text-[var(--color-ink)] tabular-nums group-hover:text-[var(--color-navy)] transition-colors">
                  {mobile}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[#C93E3C]">
                <span>{footerCopy.callMobile}</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </a>

            <a
              href={safeExternalHref(landlineHref)}
              className="group relative py-5 sm:py-7 pl-4 sm:pl-6 lg:pl-7 flex flex-col justify-between gap-3 sm:gap-4 transition-colors hover:bg-[var(--color-surface)]"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[var(--color-navy)] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[var(--color-navy)]">
                    <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>{footerCopy.officeLandline}</span>
                  </span>
                </div>
                <p className="text-[0.84rem] sm:text-[1rem] font-semibold text-[var(--color-ink)] tabular-nums group-hover:text-[var(--color-navy)] transition-colors">
                  {landline}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[var(--color-navy)]">
                <span>{footerCopy.callOffice}</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </a>
          </div>
        </div>
      </div>

      <div className="bg-[var(--color-surface)]/70">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-5 space-y-3">
          {(footerCompanyLinks.length > 0 || footerLegalLinks.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pb-3 border-b border-[var(--color-border)] text-xs font-medium text-[var(--color-text-secondary)]">
              {footerCompanyLinks.length > 0 && (
                <nav aria-label="Footer company navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  {footerCompanyLinks.map(renderFooterLink)}
                </nav>
              )}
              {footerLegalLinks.length > 0 && (
                <nav aria-label="Footer legal navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  {footerLegalLinks.map(renderFooterLink)}
                </nav>
              )}
            </div>
          )}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[var(--color-text-muted)]">
            <p>{copyrightText}</p>
            {footerCreditText && <p>{footerCreditText}</p>}
          </div>
        </div>
      </div>
    </footer>
  );
};
