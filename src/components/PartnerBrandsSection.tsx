import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  DEFAULT_PARTNERS_COPY,
  resolvePartnerBrands,
} from '../../shared/defaults.ts';
import type { PartnerBrandItem } from '../../shared/types.ts';
import { safeExternalHref } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';
import { MaskedLine, StaggerReveal } from './MotionPrimitives.tsx';

const WORDMARK_REGISTRY: Record<string, () => React.ReactNode> = {
  ebmpapst: () => (
    <span className="text-[1.4rem] sm:text-[1.5rem] font-extrabold tracking-[-0.04em] leading-none select-none transition-colors duration-300">
      <span className="text-[#182230]">ebm</span>
      <span className="text-[#4B5868] group-hover:text-[#1E6BB8] transition-colors duration-300">
        papst
      </span>
    </span>
  ),
  'epcos-tdk': () => (
    <div className="flex flex-col items-center gap-1 select-none">
      <svg viewBox="0 0 42 26" className="w-8 h-5" fill="none" aria-hidden="true">
        <path
          d="M21 2L38 24H31.5L21 10.5L10.5 24H4L21 2Z"
          className="fill-[#657283] group-hover:fill-[#0077A8] transition-colors duration-300"
        />
        <rect x="8" y="13" width="26" height="2" className="fill-white" />
        <rect x="5" y="18" width="32" height="2" className="fill-white" />
      </svg>
      <span className="text-[0.82rem] font-black tracking-[0.06em] text-[#182230]">
        EPCOS/TDK
      </span>
    </div>
  ),
  'honeywell-salisbury': () => (
    <div className="flex flex-col items-end leading-none select-none">
      <span className="text-[1.25rem] sm:text-[1.35rem] font-black tracking-[-0.03em] text-[#243244] group-hover:text-[#C93E3C] transition-colors duration-300">
        Honeywell
      </span>
      <span className="text-[0.6rem] font-extrabold italic tracking-[0.14em] uppercase mt-0.5 text-[#8C98A7] group-hover:text-[#C89028] transition-colors duration-300">
        Salisbury
      </span>
    </div>
  ),
  'psc-thermal': () => (
    <div className="flex flex-col items-center leading-none select-none">
      <span className="text-[1.35rem] font-black tracking-[0.12em] text-[#243244] group-hover:text-[#1A4378] transition-colors duration-300">
        PSC
      </span>
      <span className="text-[0.58rem] font-semibold uppercase tracking-[0.22em] text-[#657283] mt-1">
        Thermal Solutions
      </span>
    </div>
  ),
  semikron: () => (
    <div className="inline-flex items-center gap-2 select-none">
      <svg viewBox="0 0 28 28" className="w-6 h-6 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M14 2L24.5 8V20L14 26L3.5 20V8L14 2Z"
          strokeWidth="2.4"
          className="stroke-[#657283] group-hover:stroke-[#C93E3C] transition-colors duration-300"
        />
        <path
          d="M10 11H18M10 17H18"
          strokeWidth="2.2"
          strokeLinecap="round"
          className="stroke-[#657283] group-hover:stroke-[#C93E3C] transition-colors duration-300"
        />
      </svg>
      <span className="text-[1.08rem] font-extrabold tracking-[0.06em] text-[#182230] group-hover:text-[#C93E3C] transition-colors duration-300">
        SEMIKRON
      </span>
    </div>
  ),
  infineon: () => (
    <div className="relative inline-flex items-center justify-center px-3 py-1.5 select-none">
      <svg
        viewBox="0 0 112 42"
        className="w-[104px] h-[38px]"
        fill="none"
        aria-hidden="true"
      >
        <ellipse
          cx="56"
          cy="21"
          rx="50"
          ry="16"
          transform="rotate(-8 56 21)"
          strokeWidth="2"
          className="stroke-[#8C98A7] group-hover:stroke-[#C93E3C] transition-colors duration-300"
        />
      </svg>
      <span className="absolute text-[1.15rem] font-semibold tracking-[-0.02em] text-[#182230]">
        infineon
      </span>
    </div>
  ),
  teltonika: () => (
    <div className="inline-flex items-center gap-1.5 select-none">
      <svg viewBox="0 0 28 24" className="w-6 h-5 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M2 12L10 4L14 8L10 12L14 16L10 20L2 12Z"
          className="fill-[#657283] group-hover:fill-[#1A4378] transition-colors duration-300"
        />
        <path
          d="M12 12L20 4L24 8L20 12L24 16L20 20L12 12Z"
          className="fill-[#8C98A7] group-hover:fill-[#1E6BB8] transition-colors duration-300"
        />
      </svg>
      <span className="text-[0.98rem] font-extrabold italic tracking-[0.04em] text-[#182230] group-hover:text-[#1A4378] transition-colors duration-300">
        TELTONIKA
      </span>
    </div>
  ),
};

function renderBrandMark(brand: PartnerBrandItem): React.ReactNode {
  if (brand.logoImageUrl) {
    return (
      <img
        src={brand.logoImageUrl}
        alt={brand.name}
        referrerPolicy="no-referrer"
        className="max-h-[44px] max-w-[160px] object-contain"
      />
    );
  }
  const renderer = brand.wordmarkKey ? WORDMARK_REGISTRY[brand.wordmarkKey] : undefined;
  if (renderer) return renderer();
  return (
    <span className="text-[1.1rem] font-extrabold tracking-[0.02em] text-[#182230] group-hover:text-[#1A4378] transition-colors duration-300 text-center leading-tight">
      {brand.name}
    </span>
  );
}

export const PartnerBrandsSection: React.FC = () => {
  const { bootstrap } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [isPaused, setIsPaused] = useState(false);

  const settings = bootstrap?.settings;
  const enabled = settings?.partnersEnabled !== false;
  const eyebrow = settings?.partnersEyebrow || DEFAULT_PARTNERS_COPY.eyebrow;
  const headline = settings?.partnersHeadline || DEFAULT_PARTNERS_COPY.headline;
  const description = settings?.partnersDescription || DEFAULT_PARTNERS_COPY.description;

  const brands = useMemo(
    () => resolvePartnerBrands(settings?.partnerBrands).filter((b) => b.visible !== false),
    [settings?.partnerBrands]
  );

  const marqueeBrands = useMemo(() => [...brands, ...brands], [brands]);

  if (!enabled || brands.length === 0) {
    return null;
  }

  const wrapCard = (brand: PartnerBrandItem, key: string, className: string, content: React.ReactNode) => {
    if (brand.websiteUrl) {
      return (
        <a
          key={key}
          href={safeExternalHref(brand.websiteUrl)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={brand.name}
          className={className}
        >
          {content}
        </a>
      );
    }
    return (
      <div key={key} className={className}>
        {content}
      </div>
    );
  };

  return (
    <section
      className="relative bg-[var(--color-surface)] border-b border-[var(--color-border)] py-10 sm:py-16 overflow-x-clip"
      aria-label="Global Industrial Partner Brands"
    >
      <div className="max-w-[920px] mx-auto px-4 sm:px-6 text-center mb-7 sm:mb-10">
        <StaggerReveal y={14} duration={0.45}>
          <p className="inline-flex items-center justify-center gap-3.5 text-xs font-semibold tracking-[0.16em] uppercase text-[#8A6017] mb-4">
            <span className="w-8 h-[1.5px] bg-[var(--color-gold)]" aria-hidden="true" />
            <span>{eyebrow}</span>
            <span className="w-8 h-[1.5px] bg-[var(--color-gold)]" aria-hidden="true" />
          </p>
        </StaggerReveal>

        <MaskedLine delay={0.06}>
          <h2 className="font-display text-[clamp(1.95rem,3.4vw,2.95rem)] leading-[1.15] tracking-[-0.015em] text-[var(--color-ink)] font-medium text-balance">
            {headline}
          </h2>
        </MaskedLine>

        <StaggerReveal delay={0.14} y={14}>
          <p className="mt-4 text-[0.98rem] sm:text-[1.02rem] leading-[1.7] text-[var(--color-text-secondary)] max-w-[640px] mx-auto">
            {description}
          </p>
          <div
            aria-hidden="true"
            className="mt-6 w-16 h-[2.5px] mx-auto rounded-full bg-gradient-to-r from-[var(--color-navy)] via-[var(--color-gold)] to-[#C93E3C]"
          />
        </StaggerReveal>
      </div>

      {!prefersReducedMotion ? (
        <div
          className="relative w-full overflow-hidden py-2"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-8 sm:w-28 bg-gradient-to-r from-[#FAFBFC] to-transparent z-10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-8 sm:w-28 bg-gradient-to-l from-[#FAFBFC] to-transparent z-10"
          />

          <motion.div
            className="flex w-max gap-3 sm:gap-5"
            animate={isPaused ? undefined : { x: ['0%', '-50%'] }}
            transition={{
              x: {
                repeat: Infinity,
                repeatType: 'loop',
                duration: 32,
                ease: 'linear',
              },
            }}
          >
            {marqueeBrands.map((brand, idx) =>
              wrapCard(
                brand,
                `${brand.id}-${idx}`,
                'group relative w-[166px] sm:w-[248px] h-[94px] sm:h-[118px] shrink-0 rounded-[8px] bg-[#FAFBFC] border border-[#DCE3EC] hover:bg-white hover:border-[#BFCBD8] hover:shadow-[0_18px_36px_-24px_rgba(24,34,48,0.2)] transition-all duration-300 flex flex-col items-center justify-center px-3 sm:px-5 overflow-hidden',
                <>
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-0 right-0 h-[2.5px] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
                    style={{ backgroundColor: brand.accentHex }}
                  />
                  <div className="flex items-center justify-center h-[52px]">
                    {renderBrandMark(brand)}
                  </div>
                  <p className="mt-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#8C98A7] group-hover:text-[#4B5868] transition-colors">
                    {brand.categoryLabel}
                  </p>
                </>
              )
            )}
          </motion.div>
        </div>
      ) : (
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
            {brands.map((brand) =>
              wrapCard(
                brand,
                brand.id,
                'group relative h-[118px] rounded-[8px] bg-[#FAFBFC] border border-[#DCE3EC] flex flex-col items-center justify-center px-4 overflow-hidden',
                <>
                  <div className="flex items-center justify-center h-[50px]">
                    {renderBrandMark(brand)}
                  </div>
                  <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8C98A7] text-center">
                    {brand.categoryLabel}
                  </p>
                </>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
};
