import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { HeroCarousel } from '../components/HeroCarousel.tsx';
import {
  CountUpMetric,
  CurtainReveal,
  EditorialParallax,
  MaskedLine,
  ScrollRule,
  StaggerReveal,
} from '../components/MotionPrimitives.tsx';
import { PartnerBrandsSection } from '../components/PartnerBrandsSection.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { WhyChooseUsSection } from '../components/WhyChooseUsSection.tsx';
import {
  resolveHomeMetrics,
  resolvePartnerships,
  resolveSiteUiCopy,
} from '../../shared/defaults.ts';
import { useApp } from '../lib/appContext.tsx';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const HomePage: React.FC = () => {
  const { bootstrap } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [selectedServiceIdx, setSelectedServiceIdx] = useState(0);
  const serviceStageRef = useRef<HTMLDivElement>(null);

  const homePage = bootstrap?.pages['home'];
  const categories = bootstrap?.categories || [];
  const services = bootstrap?.services || [];
  const banners = bootstrap?.banners || [];
  const bannerConfig = bootstrap?.bannerConfig || {
    autoplay: true,
    intervalMs: 7000,
    pauseOnHover: true,
  };
  const uiCopy = resolveSiteUiCopy(bootstrap?.settings.uiCopy);

  useEffect(() => {
    document.title =
      homePage?.seoTitle || bootstrap?.settings.defaultSeoTitle || 'MRC International FZE';
    const desc = homePage?.seoDescription || bootstrap?.settings.defaultSeoDescription;
    if (desc) {
      let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'description';
        document.head.appendChild(meta);
      }
      meta.content = desc;
    }
  }, [
    homePage?.seoTitle,
    homePage?.seoDescription,
    bootstrap?.settings.defaultSeoTitle,
    bootstrap?.settings.defaultSeoDescription,
  ]);

  const whoWeAre = homePage?.sections.find((s) => s.key === 'who_we_are' && s.visible !== false);
  const categoriesSection = homePage?.sections.find((s) => s.key === 'product_categories' && s.visible !== false);
  const servicesSection = homePage?.sections.find((s) => s.key === 'our_services' && s.visible !== false);

  const activeService = services[selectedServiceIdx] || services[0];

  const totalProductsCount = useMemo(
    () => categories.reduce((sum, c) => sum + c.productCount, 0),
    [categories]
  );

  // CMS-configurable company overview metrics (defaults match verified mrcint.com facts)
  const companyMetrics = useMemo(() => {
    const raw = resolveHomeMetrics(bootstrap?.settings.homeMetrics).filter((m) => m.visible !== false);
    const liveValues = {
      products: totalProductsCount || 21,
      categories: categories.length || 3,
      services: services.length || 6,
    };
    return raw.map((m) => {
      const value =
        m.useLiveCount && m.useLiveCount !== 'none'
          ? liveValues[m.useLiveCount]
          : m.value;
      const detail = m.detail
        .replace(/\{productCount\}/g, String(liveValues.products))
        .replace(/\{categoryCount\}/g, String(liveValues.categories))
        .replace(/\{serviceCount\}/g, String(liveValues.services));
      return {
        ...m,
        value,
        detail,
      };
    });
  }, [bootstrap?.settings.homeMetrics, totalProductsCount, categories.length, services.length]);

  // CMS-configurable partnership commitments (defaults match mrcint.com)
  const partnerships = useMemo(
    () => resolvePartnerships(bootstrap?.settings.partnerships).filter((p) => p.visible !== false),
    [bootstrap?.settings.partnerships]
  );

  const selectService = (idx: number, scrollToStage = false) => {
    setSelectedServiceIdx(idx);
    if (scrollToStage && serviceStageRef.current) {
      const top = serviceStageRef.current.getBoundingClientRect().top + window.scrollY - 120;
      window.scrollTo({ top, behavior: 'smooth' });
    }
  };

  return (
    <main className="bg-transparent">
      {/* SECTION 01: Light Architectural Hero Banner */}
      <HeroCarousel slides={banners} config={bannerConfig} />

      {/* SECTION 02: Verified Statistics Strip from mrcint.com */}
      {companyMetrics.length > 0 && (
        <section className="bg-[#FFFFFF]/72 border-b border-[#E6EBF1]" aria-label="Company Overview Metrics">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-[#E6EBF1]">
              {companyMetrics.map((metric, idx) => (
                <StaggerReveal
                  key={metric.id}
                  delay={idx * 0.08}
                  y={24}
                  className={`py-5 sm:py-8 ${
                    idx === 0
                      ? 'pr-4 sm:pr-0 lg:pr-8'
                      : idx === companyMetrics.length - 1
                        ? 'pl-4 sm:pl-8 lg:pl-8'
                        : idx % 2 === 1
                          ? 'pl-4 sm:pl-8 lg:px-8'
                          : 'pr-4 sm:pr-0 lg:px-8'
                  } ${idx >= 2 ? 'border-t lg:border-t-0 border-[#E6EBF1]' : ''} ${
                    idx % 2 === 1 ? 'border-l lg:border-l-0 border-[#E6EBF1]' : ''
                  }`}
                >
                  <div
                    className="w-6 sm:w-7 h-[2px] mb-2.5 sm:mb-3.5"
                    style={{ backgroundColor: metric.accentHex }}
                    aria-hidden="true"
                  />
                  <div className="font-display text-[1.95rem] sm:text-[clamp(2.35rem,3.6vw,3.35rem)] leading-none font-medium text-[#182230]">
                    <CountUpMetric value={metric.value} suffix={metric.suffix} />
                  </div>
                  <p className="mt-2 sm:mt-3 text-[0.82rem] sm:text-[0.95rem] font-semibold text-[#182230]">
                    {metric.label}
                  </p>
                  <p className="mt-1 sm:mt-1.5 text-[0.74rem] sm:text-[0.85rem] leading-relaxed text-[#657283] max-w-[260px]">
                    {metric.detail}
                  </p>
                </StaggerReveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 03: Who We Are + Authentic MRC Commitments */}
      {whoWeAre && (
        <section className="bg-[#FAFBFC] py-9 sm:py-14 lg:py-16 overflow-x-clip">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 relative">
                <CurtainReveal
                  direction="up"
                  className="relative h-full min-h-[210px] sm:min-h-[360px] rounded-[6px] border border-[#DCE3EC] bg-[#EEF2F6]"
                >
                  <EditorialParallax distance={32} className="w-full h-full">
                    <SafeImage
                      src={whoWeAre.imageUrl}
                      alt={uiCopy.home.whoWeAreImageAlt}
                      className="w-full h-[116%] -mt-[8%] object-cover"
                    />
                  </EditorialParallax>
                </CurtainReveal>
                <div
                  className="hidden sm:block absolute -bottom-3 -right-3 w-28 h-28 border-r-2 border-b-2 border-[#C89028]/70 pointer-events-none"
                  aria-hidden="true"
                />
              </div>

              <div className="lg:col-span-6 flex flex-col justify-center lg:pl-6">
                {whoWeAre.label && (
                  <StaggerReveal y={16} duration={0.5}>
                    <p className="inline-flex items-center gap-3 text-xs font-semibold tracking-[0.15em] uppercase text-[#8A6017] mb-4">
                      <span className="w-8 h-[1.5px] bg-[#C89028]" aria-hidden="true" />
                      <span>{whoWeAre.label}</span>
                    </p>
                  </StaggerReveal>
                )}

                <MaskedLine delay={0.08}>
                  <h2 className="font-display text-[clamp(2rem,3.6vw,3.15rem)] leading-[1.12] text-[#182230] font-medium">
                    {whoWeAre.title}
                  </h2>
                </MaskedLine>

                <ScrollRule className="h-[1.5px] w-16 bg-[#1A4378] my-6" delay={0.18} />

                <StaggerReveal delay={0.22} y={24}>
                  <p className="text-[1.03rem] leading-[1.75] text-[#4B5868] max-w-[540px]">
                    {whoWeAre.body}
                  </p>
                  {whoWeAre.secondaryBody && (
                    <p className="mt-4 text-[0.98rem] leading-[1.75] text-[#657283] max-w-[540px]">
                      {whoWeAre.secondaryBody}
                    </p>
                  )}
                </StaggerReveal>
              </div>
            </div>

            {/* 3-Column Authentic Partnership Commitments from mrcint.com */}
            {partnerships.length > 0 && (
              <div className="mt-10 pt-8 border-t border-[#DCE3EC] grid grid-cols-1 md:grid-cols-3 gap-7 lg:gap-10">
                {partnerships.map((item, idx) => (
                  <StaggerReveal key={item.id} delay={idx * 0.1} y={26}>
                    <div className="flex items-baseline gap-3 mb-3">
                      <span className="text-xs font-semibold tabular-nums text-[#C89028]">
                        {item.index}
                      </span>
                      <ScrollRule className="h-px flex-1 bg-[#DCE3EC]" delay={idx * 0.12} />
                    </div>
                    <h3 className="font-display text-[1.45rem] leading-snug text-[#182230] font-medium">
                      {item.title}
                    </h3>
                    <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-[#4B5868]">
                      {item.body}
                    </p>
                  </StaggerReveal>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 04: Product Categories */}
      {categoriesSection && (
        <section className="bg-[#F2F5F8] py-9 sm:py-14 lg:py-16 border-y border-[#DCE3EC]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8 lg:mb-10">
              <div className="max-w-[640px]">
                {categoriesSection.label && (
                  <StaggerReveal y={14} duration={0.5}>
                    <p className="inline-flex items-center gap-3 text-xs font-semibold tracking-[0.15em] uppercase text-[#8A6017] mb-3.5">
                      <span className="w-8 h-[1.5px] bg-[#C89028]" aria-hidden="true" />
                      <span>{categoriesSection.label}</span>
                    </p>
                  </StaggerReveal>
                )}
                <MaskedLine delay={0.08}>
                  <h2 className="font-display text-[clamp(2rem,3.4vw,3.05rem)] leading-[1.14] text-[#182230] font-medium">
                    {categoriesSection.title}
                  </h2>
                </MaskedLine>
                <StaggerReveal delay={0.18} y={20}>
                  <p className="mt-3 text-[1rem] leading-relaxed text-[#4B5868]">
                    {categoriesSection.body}
                  </p>
                </StaggerReveal>
              </div>
              <StaggerReveal delay={0.2} y={16}>
                <Link to={categoriesSection.ctaLink || '/products'} className="btn-primary shrink-0 group">
                  <span>{categoriesSection.ctaLabel || 'View All Products'}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </Link>
              </StaggerReveal>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-7 lg:gap-8">
              {categories.map((cat, index) => (
                <StaggerReveal key={cat.id} delay={index * 0.12} y={36} className="h-full">
                  <article className="group h-full flex flex-col bg-white border border-[#DCE3EC] rounded-[6px] overflow-hidden transition-all duration-300 hover:border-[#1A4378]/50 hover:-translate-y-1.5 hover:shadow-[0_22px_48px_-24px_rgba(24,34,48,0.18)]">
                    <Link
                      to={`/products/category/${cat.slug}`}
                      className="relative aspect-[4/3] w-full overflow-hidden bg-[#E8EDF3]"
                    >
                      <CurtainReveal delay={index * 0.08} className="w-full h-full">
                        <SafeImage
                          src={cat.imageUrl}
                          alt={cat.name}
                          fallbackTitle={cat.name}
                          className="w-full h-full object-cover object-[75%_center] transition-transform duration-700 ease-out group-hover:scale-105"
                        />
                      </CurtainReveal>
                    </Link>

                    <div className="p-5 sm:p-6 flex flex-col flex-1">
                      <h3 className="font-display text-[1.58rem] leading-snug text-[#182230] font-medium">
                        <Link
                          to={`/products/category/${cat.slug}`}
                          className="hover:text-[#1A4378] transition-colors"
                        >
                          {cat.name}
                        </Link>
                      </h3>

                      <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-[#4B5868] flex-1">
                        {cat.shortDescription}
                      </p>

                      <div className="mt-6 pt-5 border-t border-[#E8EDF3] flex items-center justify-between">
                        <Link
                          to={`/products/category/${cat.slug}`}
                          className="inline-flex items-center gap-2 text-[0.9rem] font-semibold text-[#182230] group-hover:text-[#1A4378] transition-colors"
                        >
                          <span>{uiCopy.home.exploreCategoryLabel}</span>
                          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1.5" />
                        </Link>
                        <span
                          className={`w-2 h-2 rounded-full transition-opacity opacity-0 group-hover:opacity-100 ${
                            index === 0 ? 'bg-[#1A4378]' : index === 1 ? 'bg-[#C89028]' : 'bg-[#C93E3C]'
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                  </article>
                </StaggerReveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 05: Completely Redesigned Editorial Services Showcase */}
      {servicesSection && services.length > 0 && (
        <section className="bg-[#FFFFFF] py-9 sm:py-14 lg:py-16">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-7 lg:mb-8">
              <div className="max-w-[680px]">
                {servicesSection.label && (
                  <StaggerReveal y={14} duration={0.5}>
                    <p className="inline-flex items-center gap-3 text-xs font-semibold tracking-[0.15em] uppercase text-[#8A6017] mb-3.5">
                      <span className="w-8 h-[1.5px] bg-[#C89028]" aria-hidden="true" />
                      <span>{servicesSection.label}</span>
                    </p>
                  </StaggerReveal>
                )}
                <MaskedLine delay={0.08}>
                  <h2 className="font-display text-[clamp(2rem,3.4vw,3.05rem)] leading-[1.14] text-[#182230] font-medium">
                    {servicesSection.title}
                  </h2>
                </MaskedLine>
              </div>
              <StaggerReveal delay={0.18} y={16}>
                <Link to={servicesSection.ctaLink || '/services'} className="btn-secondary shrink-0 group">
                  <span>{servicesSection.ctaLabel || 'View All Services'}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </Link>
              </StaggerReveal>
            </div>

            {/* Interactive Horizontal Numbered Service Selector Rail */}
            <div ref={serviceStageRef} className="border-b border-[#DCE3EC] mb-0 overflow-x-auto">
              <div
                className="flex items-stretch min-w-max lg:min-w-0 lg:grid lg:grid-cols-6"
                role="tablist"
                aria-label="Select a Service"
              >
                {services.map((service, idx) => {
                  const isActive = idx === selectedServiceIdx;
                  return (
                    <button
                      key={service.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => selectService(idx)}
                      className={`relative px-5 py-4 text-left transition-colors cursor-pointer group ${
                        isActive ? 'text-[#182230]' : 'text-[#657283] hover:text-[#182230]'
                      }`}
                    >
                      <span
                        className={`block text-[11px] font-semibold tabular-nums mb-1 transition-colors ${
                          isActive ? 'text-[#C89028]' : 'text-[#8C98A7] group-hover:text-[#1A4378]'
                        }`}
                      >
                        {service.numberLabel}
                      </span>
                      <span className="block text-[0.875rem] font-semibold whitespace-nowrap lg:whitespace-normal lg:line-clamp-2 leading-snug">
                        {service.title}
                      </span>
                      {isActive && (
                        <motion.span
                          layoutId="activeServiceIndicator"
                          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                          className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-gradient-to-r from-[#1A4378] via-[#C89028] to-[#C93E3C]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Asymmetric Full-Width Editorial Spotlight Stage */}
            <div className="border-x border-b border-[#DCE3EC] bg-[#FAFBFC] grid grid-cols-1 lg:grid-cols-12 items-stretch">
              {/* Left: Widescreen Visual Stage */}
              <div className="lg:col-span-7 relative min-h-[200px] sm:min-h-[340px] lg:min-h-[390px] overflow-hidden bg-[#E8EDF3]">
                <AnimatePresence mode="wait">
                  {activeService && (
                    <motion.div
                      key={activeService.id}
                      initial={
                        prefersReducedMotion
                          ? { opacity: 1 }
                          : { opacity: 0, scale: 1.06, x: 18 }
                      }
                      animate={{ opacity: 1, scale: 1, x: 0 }}
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : { opacity: 0, x: -18 }
                      }
                      transition={{ duration: 0.48, ease: EASE_OUT_EXPO }}
                      className="absolute inset-0"
                    >
                      <SafeImage
                        src={activeService.imageUrl}
                        alt={activeService.title}
                        fallbackTitle={activeService.title}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#182230]/75 via-[#182230]/15 to-transparent" />
                      <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8 flex items-end justify-between gap-4 text-white">
                        <div>
                          <p className="font-display text-2xl sm:text-3xl leading-tight">
                            {activeService.title}
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Right: Clean Detail Panel with Key Highlights */}
              <div className="lg:col-span-5 p-6 sm:p-7 lg:p-8 flex flex-col justify-between bg-white">
                <AnimatePresence mode="wait">
                  {activeService && (
                    <motion.div
                      key={activeService.id}
                      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
                      transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
                      className="flex flex-col h-full justify-between"
                    >
                      <div>
                        <h3 className="font-display text-[clamp(1.65rem,2.4vw,2.2rem)] leading-[1.18] text-[#182230] font-medium">
                          {activeService.title}
                        </h3>
                        <p className="mt-4 text-[0.96rem] leading-[1.7] text-[#4B5868]">
                          {activeService.detailedDescription || activeService.shortDescription}
                        </p>

                        {activeService.highlights && activeService.highlights.length > 0 && (
                          <div className="mt-7 pt-6 border-t border-[#E6EBF1]">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#657283] mb-3.5">
                              {uiCopy.home.keyAreasLabel}
                            </p>
                            <ul className="space-y-2.5">
                              {activeService.highlights.slice(0, 4).map((item) => (
                                <li
                                  key={item}
                                  className="flex items-start gap-2.5 text-[0.9rem] text-[#182230]"
                                >
                                  <Check className="w-4 h-4 text-[#C89028] mt-0.5 shrink-0" strokeWidth={2.2} />
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div className="mt-8 pt-6 border-t border-[#E6EBF1] flex flex-wrap items-center gap-4">
                        <Link
                          to={`/lets-talk?type=SERVICE&service=${encodeURIComponent(activeService.id)}`}
                          className="btn-primary !min-h-[44px] !py-2 !px-6 !text-sm"
                        >
                          {activeService.ctaLabel || 'Enquire Now'}
                        </Link>
                        <Link
                          to={`/services/${activeService.slug}`}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A4378] hover:text-[#C93E3C] transition-colors"
                        >
                          <span>{uiCopy.home.fullDetailsLabel}</span>
                          <ArrowUpRight className="w-4 h-4" />
                        </Link>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 05B: Dynamic Why Choose Us, Mission & Core Pillars */}
      <WhyChooseUsSection />

      {/* SECTION 05C: Dynamic Global Partner Brands Showcase */}
      <PartnerBrandsSection />
    </main>
  );
};
