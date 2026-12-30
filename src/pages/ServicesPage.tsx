import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Compass,
  GraduationCap,
  Layers,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';
import { PartnerBrandsSection } from '../components/PartnerBrandsSection.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { useApp } from '../lib/appContext.tsx';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const SERVICE_ICONS: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  Compass,
  Wrench,
  ShieldCheck,
  RefreshCw,
  GraduationCap,
  Layers,
};

function getServiceIcon(iconName?: string) {
  if (iconName && SERVICE_ICONS[iconName]) return SERVICE_ICONS[iconName];
  return Compass;
}

export const ServicesPage: React.FC = () => {
  const { serviceSlug } = useParams<{ serviceSlug?: string }>();
  const { bootstrap } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const services = bootstrap?.services || [];
  const page = bootstrap?.pages['services'];
  const hero = page?.sections.find((s) => s.key === 'hero');
  const srvCopy = resolveSiteUiCopy(bootstrap?.settings.uiCopy).services;

  const [selectedId, setSelectedId] = useState<string>('');
  const [mobileOpenId, setMobileOpenId] = useState<string>('');

  const focusedService = serviceSlug ? services.find((s) => s.slug === serviceSlug) : undefined;

  useEffect(() => {
    if (focusedService) {
      document.title = focusedService.seoTitle || `${focusedService.title} | MRC International`;
    } else {
      document.title = page?.seoTitle || 'Our Services | MRC International';
    }
  }, [focusedService, page?.seoTitle]);

  useEffect(() => {
    if (services.length === 0) return;
    if (!selectedId || !services.some((s) => s.id === selectedId)) {
      setSelectedId(services[0].id);
    }
    if (!mobileOpenId) {
      setMobileOpenId(services[0].id);
    }
  }, [services, selectedId, mobileOpenId]);

  const activeService = services.find((s) => s.id === selectedId) || services[0];

  // Clean, uncluttered single-service detail page
  if (serviceSlug && focusedService) {
    const otherServices = services.filter((s) => s.id !== focusedService.id);

    return (
      <main className="pt-[72px] min-h-screen bg-[#FFFFFF]">
        <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-16 sm:pt-12 sm:pb-20">
          <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-[#657283] mb-8 flex items-center gap-2">
            <Link to="/" className="hover:text-[#182230] transition-colors">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link to="/services" className="hover:text-[#182230] transition-colors">
              {srvCopy.breadcrumbLabel}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#182230] font-medium">{focusedService.title}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="font-display text-[clamp(2.15rem,4vw,3.3rem)] leading-[1.1] tracking-[-0.015em] text-[#182230] font-medium">
                {focusedService.title}
              </h1>
              <div
                aria-hidden="true"
                className="w-14 h-[2px] bg-gradient-to-r from-[#1A4378] via-[#C89028] to-[#C93E3C]"
              />
              <p className="text-[1.06rem] leading-[1.7] text-[#243244] font-medium">
                {focusedService.shortDescription}
              </p>
              <p className="text-[0.98rem] leading-[1.78] text-[#4B5868]">
                {focusedService.detailedDescription}
              </p>

              {focusedService.highlights.length > 0 && (
                <ul className="pt-4 border-t border-[#E6EBF1] space-y-2.5">
                  {focusedService.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2.5 text-[0.95rem] text-[#243244]">
                      <Check className="w-4 h-4 text-[#1A4378] mt-1 shrink-0" strokeWidth={2.4} />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="pt-4 flex flex-wrap items-center gap-5">
                <Link
                  to={`/lets-talk?type=SERVICE&service=${encodeURIComponent(focusedService.id)}`}
                  className="btn-primary group"
                >
                  <span>{focusedService.ctaLabel || 'Enquire Now'}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link
                  to="/services"
                  className="text-sm font-semibold text-[#4B5868] hover:text-[#182230] underline decoration-[#DCE3EC] hover:decoration-[#1A4378] underline-offset-4 transition-colors"
                >
                  {srvCopy.backToAllLabel}
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-[12px] overflow-hidden border border-[#E6EBF1] bg-[#F2F5F8] aspect-[4/3]">
                <SafeImage
                  src={focusedService.imageUrl}
                  alt={focusedService.title}
                  priority
                  fallbackTitle={focusedService.title}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {otherServices.length > 0 && (
            <div className="mt-16 pt-10 border-t border-[#E6EBF1]">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#8A6017] mb-5">
                {srvCopy.otherServicesHeading}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4">
                {otherServices.map((srv) => (
                  <Link
                    key={srv.id}
                    to={`/services/${srv.slug}`}
                    className="group py-3 border-b border-[#E6EBF1] flex items-center justify-between gap-3 text-[0.98rem] font-medium text-[#182230] hover:text-[#1A4378] transition-colors"
                  >
                    <span>{srv.title}</span>
                    <ArrowUpRight className="w-4 h-4 text-[#8C98A7] group-hover:text-[#1A4378] transition-colors shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        <PartnerBrandsSection />
      </main>
    );
  }

  // Fresh, Minimalist Magazine Directory Design
  return (
    <main className="pt-[72px] min-h-screen bg-[#FFFFFF]">
      {/* Minimal Centered Editorial Header */}
      <section className="bg-[#FAFBFC] border-b border-[#E6EBF1] py-12 sm:py-16">
        <div className="max-w-[820px] mx-auto px-4 sm:px-6 text-center">
          <nav
            aria-label="Breadcrumb"
            className="text-xs sm:text-sm text-[#657283] mb-5 flex items-center justify-center gap-2"
          >
            <Link to="/" className="hover:text-[#182230] transition-colors">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#182230] font-medium">{srvCopy.breadcrumbLabel}</span>
          </nav>

          <p className="inline-flex items-center justify-center gap-3.5 text-xs font-semibold tracking-[0.16em] uppercase text-[#8A6017] mb-3.5">
            <span className="w-8 h-[1.5px] bg-[#C89028]" aria-hidden="true" />
            <span>{hero?.label || srvCopy.defaultHeroLabel}</span>
            <span className="w-8 h-[1.5px] bg-[#C89028]" aria-hidden="true" />
          </p>

          <h1 className="font-display text-[clamp(2.25rem,4.5vw,3.75rem)] leading-[1.1] tracking-[-0.015em] text-[#182230] font-medium">
            {hero?.title || srvCopy.defaultHeroTitle}
          </h1>

          <p className="mt-4 text-[1rem] sm:text-[1.06rem] leading-[1.7] text-[#4B5868] max-w-[600px] mx-auto">
            {hero?.body || srvCopy.defaultHeroBody}
          </p>

          <div
            aria-hidden="true"
            className="mt-7 w-16 h-[2.5px] mx-auto rounded-full bg-gradient-to-r from-[#1A4378] via-[#C89028] to-[#C93E3C]"
          />
        </div>
      </section>

      {/* Desktop: Asymmetric Interactive Service Directory + Sticky Preview Canvas */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-12 sm:py-16 lg:py-20">
        {services.length > 0 && (
          <>
            <div className="hidden lg:grid lg:grid-cols-12 gap-12 xl:gap-16 items-start">
              {/* Left Index List */}
              <div className="lg:col-span-5 border-t border-[#E6EBF1]" role="tablist" aria-label="Services">
                {services.map((service) => {
                  const isActive = activeService?.id === service.id;
                  const Icon = getServiceIcon(service.iconName);

                  return (
                    <button
                      key={service.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onMouseEnter={() => setSelectedId(service.id)}
                      onFocus={() => setSelectedId(service.id)}
                      onClick={() => setSelectedId(service.id)}
                      className={`group relative w-full text-left py-6 px-3 border-b border-[#E6EBF1] transition-colors cursor-pointer flex items-start gap-4 ${
                        isActive ? 'bg-[#FAFBFC]' : 'hover:bg-[#FAFBFC]/70'
                      }`}
                    >
                      {/* Active left accent bar */}
                      <span
                        aria-hidden="true"
                        className={`absolute left-0 top-0 bottom-0 w-[3px] transition-all duration-300 ${
                          isActive ? 'bg-[#1A4378] opacity-100' : 'bg-transparent opacity-0'
                        }`}
                      />

                      <span
                        className={`mt-0.5 w-9 h-9 rounded-[8px] flex items-center justify-center shrink-0 transition-colors ${
                          isActive
                            ? 'bg-[#1A4378] text-white'
                            : 'bg-[#F2F5F8] text-[#4B5868] group-hover:text-[#1A4378]'
                        }`}
                      >
                        <Icon className="w-[18px] h-[18px]" strokeWidth={1.85} />
                      </span>

                      <div className="flex-1 min-w-0">
                        <h2
                          className={`font-display text-[1.35rem] leading-[1.2] font-medium transition-colors ${
                            isActive ? 'text-[#182230]' : 'text-[#4B5868] group-hover:text-[#182230]'
                          }`}
                        >
                          {service.title}
                        </h2>
                        <p className="mt-1.5 text-[0.87rem] leading-relaxed text-[#657283] line-clamp-2">
                          {service.shortDescription}
                        </p>
                      </div>

                      <ArrowRight
                        className={`mt-2 w-4 h-4 shrink-0 transition-all ${
                          isActive
                            ? 'text-[#1A4378] translate-x-0 opacity-100'
                            : 'text-[#8C98A7] -translate-x-1 opacity-0 group-hover:opacity-70 group-hover:translate-x-0'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Right Sticky Editorial Canvas */}
              <div className="lg:col-span-7 lg:sticky lg:top-[104px]">
                <AnimatePresence mode="wait">
                  {activeService && (
                    <motion.div
                      key={activeService.id}
                      role="tabpanel"
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                      transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                      className="space-y-6"
                    >
                      <div className="aspect-[16/10] w-full rounded-[12px] overflow-hidden border border-[#E6EBF1] bg-[#F2F5F8]">
                        <SafeImage
                          src={activeService.imageUrl}
                          alt={activeService.title}
                          priority
                          fallbackTitle={activeService.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="space-y-4">
                        <h3 className="font-display text-[clamp(1.8rem,2.6vw,2.45rem)] leading-[1.15] text-[#182230] font-medium">
                          {activeService.title}
                        </h3>

                        <p className="text-[1rem] leading-[1.78] text-[#4B5868] max-w-2xl">
                          {activeService.detailedDescription}
                        </p>

                        {activeService.highlights.length > 0 && (
                          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 pt-3 border-t border-[#E6EBF1]">
                            {activeService.highlights.map((h) => (
                              <li key={h} className="flex items-start gap-2.5 text-[0.92rem] text-[#243244]">
                                <Check
                                  className="w-4 h-4 text-[#1A4378] mt-1 shrink-0"
                                  strokeWidth={2.4}
                                />
                                <span>{h}</span>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="pt-4 flex flex-wrap items-center gap-6">
                          <Link
                            to={`/lets-talk?type=SERVICE&service=${encodeURIComponent(activeService.id)}`}
                            className="btn-primary group"
                          >
                            <span>{activeService.ctaLabel || 'Enquire Now'}</span>
                            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                          </Link>

                          <Link
                            to={`/services/${activeService.slug}`}
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A4378] hover:text-[#143560] underline decoration-[#1A4378]/35 underline-offset-4 transition-colors"
                          >
                            <span>{srvCopy.viewFullPageLabel}</span>
                            <ArrowUpRight className="w-4 h-4" />
                          </Link>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Mobile / Tablet: Clean Borderless Accordion */}
            <div className="lg:hidden border-t border-[#E6EBF1]">
              {services.map((service) => {
                const isOpen = mobileOpenId === service.id;
                const Icon = getServiceIcon(service.iconName);

                return (
                  <div key={service.id} className="border-b border-[#E6EBF1]">
                    <button
                      type="button"
                      onClick={() => setMobileOpenId(isOpen ? '' : service.id)}
                      aria-expanded={isOpen}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-[8px] flex items-center justify-center shrink-0 transition-colors ${
                            isOpen ? 'bg-[#1A4378] text-white' : 'bg-[#F2F5F8] text-[#4B5868]'
                          }`}
                        >
                          <Icon className="w-[18px] h-[18px]" strokeWidth={1.85} />
                        </span>
                        <h2 className="font-display text-[1.28rem] leading-tight text-[#182230] font-medium">
                          {service.title}
                        </h2>
                      </div>
                      <ChevronDown
                        className={`w-5 h-5 text-[#657283] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#1A4378]' : ''
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                          className="overflow-hidden"
                        >
                          <div className="pb-6 space-y-4">
                            <div className="aspect-[16/10] w-full rounded-[10px] overflow-hidden bg-[#F2F5F8] border border-[#E6EBF1]">
                              <SafeImage
                                src={service.imageUrl}
                                alt={service.title}
                                fallbackTitle={service.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <p className="text-[0.95rem] leading-relaxed text-[#4B5868]">
                              {service.detailedDescription}
                            </p>
                            {service.highlights.length > 0 && (
                              <ul className="space-y-2">
                                {service.highlights.map((h) => (
                                  <li key={h} className="flex items-start gap-2 text-sm text-[#243244]">
                                    <Check
                                      className="w-4 h-4 text-[#1A4378] mt-0.5 shrink-0"
                                      strokeWidth={2.4}
                                    />
                                    <span>{h}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="pt-2 flex flex-wrap items-center gap-4">
                              <Link
                                to={`/lets-talk?type=SERVICE&service=${encodeURIComponent(service.id)}`}
                                className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm group"
                              >
                                <span>{service.ctaLabel || 'Enquire Now'}</span>
                                <ArrowRight className="w-4 h-4" />
                              </Link>
                              <Link
                                to={`/services/${service.slug}`}
                                className="text-sm font-semibold text-[#1A4378] underline underline-offset-4"
                              >
                                {srvCopy.viewFullPageLabel}
                              </Link>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Leading Supply Partners Section */}
      <PartnerBrandsSection />
    </main>
  );
};
