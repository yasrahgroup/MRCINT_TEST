import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Award,
  CheckCircle2,
  Clock,
  Compass,
  FileCheck2,
  Globe,
  GraduationCap,
  HeartHandshake,
  Layers,
  Leaf,
  Lock,
  Medal,
  RefreshCw,
  ShieldCheck,
  Star,
  TrendingUp,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_WHY_CHOOSE_COPY,
  resolveCorePillars,
  resolvePurposeCards,
  resolveSiteUiCopy,
} from '../../shared/defaults.ts';
import { useApp } from '../lib/appContext.tsx';
import { MaskedLine, ScrollRule, StaggerReveal } from './MotionPrimitives.tsx';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  Layers,
  TrendingUp,
  HeartHandshake,
  Wrench,
  Award,
  Medal,
  FileCheck2,
  Lock,
  Leaf,
  ShieldCheck,
  Compass,
  RefreshCw,
  GraduationCap,
  Star,
  CheckCircle2,
  Globe,
  Zap,
  Users,
  Clock,
};

function getIconComponent(name: string, fallback: React.ComponentType<{ className?: string; strokeWidth?: number }>) {
  return ICON_MAP[name] || fallback;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(26, 67, 120, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getReadableTextAccent(hex: string): string {
  if (hex.toUpperCase() === '#C89028') return '#8A6017';
  return hex;
}

export const WhyChooseUsSection: React.FC = () => {
  const { bootstrap } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const [activePurposeIdx, setActivePurposeIdx] = useState(0);
  const [activePillarIdx, setActivePillarIdx] = useState(0);
  const [isPurposePaused, setIsPurposePaused] = useState(false);
  const [isPillarPaused, setIsPillarPaused] = useState(false);

  const settings = bootstrap?.settings;
  const enabled = settings?.whyChooseUsEnabled !== false;
  const eyebrow = settings?.whyChooseUsEyebrow || DEFAULT_WHY_CHOOSE_COPY.eyebrow;
  const headline = settings?.whyChooseUsHeadline || DEFAULT_WHY_CHOOSE_COPY.headline;
  const description = settings?.whyChooseUsDescription || DEFAULT_WHY_CHOOSE_COPY.description;
  const corePillarPrefix = resolveSiteUiCopy(settings?.uiCopy).home.corePillarPrefix;

  const purposeCards = useMemo(
    () => resolvePurposeCards(settings?.purposeCards).filter((c) => c.visible !== false),
    [settings?.purposeCards]
  );

  const corePillars = useMemo(
    () => resolveCorePillars(settings?.corePillars).filter((p) => p.visible !== false),
    [settings?.corePillars]
  );

  useEffect(() => {
    if (prefersReducedMotion || isPurposePaused || purposeCards.length <= 1) return;
    const timer = window.setInterval(() => {
      setActivePurposeIdx((prev) => (prev + 1) % purposeCards.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isPurposePaused, purposeCards.length]);

  useEffect(() => {
    if (prefersReducedMotion || isPillarPaused || corePillars.length <= 1) return;
    const timer = window.setInterval(() => {
      setActivePillarIdx((prev) => (prev + 1) % corePillars.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isPillarPaused, corePillars.length]);

  if (!enabled || (purposeCards.length === 0 && corePillars.length === 0)) {
    return null;
  }

  const safePurposeIdx = purposeCards.length > 0 ? activePurposeIdx % purposeCards.length : 0;
  const safePillarIdx = corePillars.length > 0 ? activePillarIdx % corePillars.length : 0;
  const activePillar = corePillars[safePillarIdx];
  const ActivePillarIcon = activePillar ? getIconComponent(activePillar.iconName, Wrench) : Wrench;

  return (
    <section
      className="relative bg-[var(--color-surface-alt)] border-y border-[var(--color-border)] py-10 sm:py-16 lg:py-18 overflow-x-clip"
      aria-label="Why Choose MRC International"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Balanced Centered Editorial Header */}
        <div className="max-w-[940px] mx-auto text-center mb-7 sm:mb-12">
          <StaggerReveal y={14} duration={0.45}>
            <p className="inline-flex items-center justify-center gap-3.5 text-xs font-semibold tracking-[0.16em] uppercase text-[#8A6017] mb-4">
              <span className="w-8 h-[1.5px] bg-[var(--color-gold)]" aria-hidden="true" />
              <span>{eyebrow}</span>
              <span className="w-8 h-[1.5px] bg-[var(--color-gold)]" aria-hidden="true" />
            </p>
          </StaggerReveal>

          <MaskedLine delay={0.06}>
            <h2 className="font-display text-[clamp(2rem,3.6vw,3.15rem)] leading-[1.15] tracking-[-0.015em] text-[var(--color-ink)] font-medium text-balance">
              {headline}
            </h2>
          </MaskedLine>

          <StaggerReveal delay={0.14} y={14}>
            <p className="mt-4 text-[0.98rem] sm:text-[1.02rem] leading-[1.7] text-[var(--color-text-secondary)] max-w-[600px] mx-auto">
              {description}
            </p>
            <div
              aria-hidden="true"
              className="mt-6 w-16 h-[2.5px] mx-auto rounded-full bg-gradient-to-r from-[var(--color-navy)] via-[var(--color-gold)] to-[#C93E3C]"
            />
          </StaggerReveal>
        </div>

        {/* PART 1: Interactive Purpose Deck */}
        {purposeCards.length > 0 && (
          <div
            className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-5 mb-10"
            onMouseEnter={() => setIsPurposePaused(true)}
            onMouseLeave={() => setIsPurposePaused(false)}
          >
            {purposeCards.map((card, idx) => {
              const isActive = idx === safePurposeIdx;
              const Icon = getIconComponent(card.iconName, Layers);
              const accentText = getReadableTextAccent(card.accentHex);
              return (
                <StaggerReveal key={card.id} delay={idx * 0.08} y={24} className="h-full">
                  <button
                    type="button"
                    onClick={() => setActivePurposeIdx(idx)}
                    onMouseEnter={() => setActivePurposeIdx(idx)}
                    aria-pressed={isActive}
                    className={`relative w-full h-full text-left rounded-[8px] border p-4 sm:p-7 flex flex-col justify-between transition-all duration-300 cursor-pointer overflow-hidden ${
                      isActive
                        ? 'border-[#BFCBD8] shadow-[0_20px_42px_-26px_rgba(24,34,48,0.22)] -translate-y-1'
                        : 'bg-white border-[#DCE3EC] hover:border-[#C5D0DD]'
                    }`}
                    style={isActive ? { backgroundColor: hexToRgba(card.accentHex, 0.055) } : undefined}
                  >
                    <span
                      className={`absolute top-0 left-0 right-0 h-[3px] transition-opacity duration-300 ${
                        isActive ? 'opacity-100' : 'opacity-30'
                      }`}
                      style={{ backgroundColor: card.accentHex }}
                      aria-hidden="true"
                    />

                    <div>
                      <div className="flex items-start justify-between gap-4 mb-5">
                        <div
                          className={`w-11 h-11 rounded-[6px] flex items-center justify-center transition-transform duration-300 ${
                            isActive ? 'scale-105' : 'scale-100'
                          }`}
                          style={{
                            backgroundColor: hexToRgba(card.accentHex, 0.09),
                            color: accentText,
                          }}
                        >
                          <Icon className="w-5 h-5" strokeWidth={1.75} />
                        </div>
                        <span
                          className="text-[11px] font-semibold uppercase tracking-[0.14em] tabular-nums"
                          style={{ color: isActive ? card.accentHex : '#8C98A7' }}
                        >
                          {card.index}
                        </span>
                      </div>

                      <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#657283]">
                        {card.tag}
                      </p>
                      <h3 className="mt-1.5 font-display text-[1.5rem] leading-snug text-[#182230] font-medium">
                        {card.title}
                      </h3>

                      <p className="mt-3.5 text-[0.93rem] leading-[1.7] text-[#4B5868]">
                        “{card.quote}”
                      </p>
                    </div>

                    <div className="mt-6 h-[2px] w-full bg-[#E6EBF1] rounded-full overflow-hidden">
                      {isActive && (
                        <motion.div
                          layoutId="activePurposeProgress"
                          className="h-full w-full"
                          style={{ backgroundColor: card.accentHex }}
                          transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                        />
                      )}
                    </div>
                  </button>
                </StaggerReveal>
              );
            })}
          </div>
        )}

        {/* Hairline Divider */}
        {purposeCards.length > 0 && corePillars.length > 0 && (
          <ScrollRule className="h-px w-full bg-[#DCE3EC] mb-10" delay={0.1} />
        )}

        {/* PART 2: Interactive Pillar Matrix + Dynamic Spotlight Panel */}
        {activePillar && (
          <div
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch"
            onMouseEnter={() => setIsPillarPaused(true)}
            onMouseLeave={() => setIsPillarPaused(false)}
          >
            {/* Left: 2x3 Interactive Pillar Selector Matrix */}
            <div
              className="lg:col-span-5 grid grid-cols-2 gap-3"
              role="tablist"
              aria-label="Core Strengths"
            >
              {corePillars.map((pillar, idx) => {
                const isActive = idx === safePillarIdx;
                const Icon = getIconComponent(pillar.iconName, Wrench);
                const pillarAccentText = getReadableTextAccent(pillar.accentHex);
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActivePillarIdx(idx)}
                    onMouseEnter={() => setActivePillarIdx(idx)}
                    className={`relative p-4 sm:p-5 rounded-[6px] border text-left transition-colors duration-200 cursor-pointer overflow-hidden ${
                      isActive
                        ? 'bg-white border-[#BFCBD8] shadow-[0_14px_30px_-20px_rgba(24,34,48,0.2)]'
                        : 'bg-[#FAFBFC] border-[#DCE3EC] hover:bg-white'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="activePillarBar"
                        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                        className="absolute left-0 top-0 bottom-0 w-[3.5px]"
                        style={{ backgroundColor: pillar.accentHex }}
                        aria-hidden="true"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div
                        className="w-9 h-9 rounded-[6px] flex items-center justify-center transition-colors"
                        style={
                          isActive
                            ? {
                                backgroundColor: hexToRgba(pillar.accentHex, 0.09),
                                color: pillarAccentText,
                              }
                            : { backgroundColor: '#EEF2F6', color: '#657283' }
                        }
                      >
                        <Icon className="w-4 h-4" strokeWidth={1.8} />
                      </div>
                      <span className="text-[11px] font-semibold tabular-nums text-[#8C98A7]">
                        {pillar.number}
                      </span>
                    </div>
                    <p
                      className={`text-[0.95rem] font-semibold transition-colors ${
                        isActive ? 'text-[#182230]' : 'text-[#4B5868]'
                      }`}
                    >
                      {pillar.label}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Right: Dynamic Spotlight Panel */}
            <div className="lg:col-span-7 relative bg-white border border-[#DCE3EC] rounded-[8px] p-5 sm:p-9 lg:p-10 flex flex-col justify-between overflow-hidden min-h-[240px] sm:min-h-[290px]">
              <motion.div
                animate={{ backgroundColor: activePillar.accentHex }}
                transition={{ duration: 0.35 }}
                className="absolute top-0 left-0 right-0 h-[3px]"
                aria-hidden="true"
              />

              <AnimatePresence mode="wait">
                <motion.span
                  key={`num-${activePillar.id}`}
                  aria-hidden="true"
                  initial={prefersReducedMotion ? { opacity: 0.05 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 0.055, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
                  transition={{ duration: 0.38, ease: EASE_OUT_EXPO }}
                  className="pointer-events-none select-none absolute right-6 top-3 font-display text-[clamp(4.5rem,9vw,7.5rem)] leading-none font-medium text-[#182230] tabular-nums"
                >
                  {activePillar.number}
                </motion.span>
              </AnimatePresence>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activePillar.id}
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
                  transition={{ duration: 0.34, ease: EASE_OUT_EXPO }}
                  className="relative z-10 flex flex-col justify-between h-full"
                >
                  <div>
                    <div className="flex items-center gap-3.5 mb-5">
                      <div
                        className="w-12 h-12 rounded-[6px] flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: hexToRgba(activePillar.accentHex, 0.09),
                          color: getReadableTextAccent(activePillar.accentHex),
                        }}
                      >
                        <ActivePillarIcon className="w-6 h-6" strokeWidth={1.7} />
                      </div>
                      <div>
                        <p
                          className="text-[11px] font-semibold uppercase tracking-[0.14em]"
                          style={{ color: getReadableTextAccent(activePillar.accentHex) }}
                        >
                          {corePillarPrefix} {activePillar.number}
                        </p>
                        <p className="text-xs text-[#657283] mt-0.5">{activePillar.label}</p>
                      </div>
                    </div>

                    <h3 className="font-display text-[clamp(1.65rem,2.6vw,2.35rem)] leading-[1.18] text-[#182230] font-medium max-w-[540px]">
                      {activePillar.headline}
                    </h3>

                    <p className="mt-4 text-[0.98rem] leading-[1.72] text-[#4B5868] max-w-[580px]">
                      {activePillar.description}
                    </p>
                  </div>

                  {activePillar.points.length > 0 && (
                    <div className="mt-7 pt-5 border-t border-[#E6EBF1] grid grid-cols-1 sm:grid-cols-3 gap-4">
                      {activePillar.points.map((point) => (
                        <div key={point} className="flex items-start gap-2.5 text-[0.86rem] text-[#182230]">
                          <span
                            className="w-1.5 h-1.5 rounded-full mt-2 shrink-0"
                            style={{ backgroundColor: activePillar.accentHex }}
                            aria-hidden="true"
                          />
                          <span className="leading-snug">{point}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              <div className="relative z-10 mt-6 flex items-center justify-end gap-1.5">
                {corePillars.map((pillar, idx) => {
                  const isActive = idx === safePillarIdx;
                  return (
                    <button
                      key={pillar.id}
                      type="button"
                      aria-label={`View ${pillar.label}`}
                      onClick={() => setActivePillarIdx(idx)}
                      className="py-1.5 cursor-pointer"
                    >
                      <span
                        className={`block h-[2.5px] rounded-full transition-all duration-300 ${
                          isActive ? 'w-8' : 'w-3 bg-[#182230]/20 hover:bg-[#182230]/40'
                        }`}
                        style={isActive ? { backgroundColor: pillar.accentHex } : undefined}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
