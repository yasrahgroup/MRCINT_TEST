import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BannerConfig, BannerSlide } from '../../shared/types.ts';
import { SafeImage } from './SafeImage.tsx';

interface HeroCarouselProps {
  slides: BannerSlide[];
  config: BannerConfig;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const HeroCarousel: React.FC<HeroCarouselProps> = ({ slides, config }) => {
  if (!slides || slides.length === 0) return null;
  return <HeroCarouselContent slides={slides} config={config} />;
};

const HeroCarouselContent: React.FC<HeroCarouselProps> = ({ slides, config }) => {
  const prefersReducedMotion = useReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });

  const mediaY = useTransform(scrollYProgress, [0, 1], ['0%', prefersReducedMotion ? '0%' : '18%']);
  const mediaScale = useTransform(scrollYProgress, [0, 1], [1, prefersReducedMotion ? 1 : 1.09]);
  const copyY = useTransform(scrollYProgress, [0, 1], ['0%', prefersReducedMotion ? '0%' : '12%']);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.72], [1, prefersReducedMotion ? 1 : 0.15]);
  const ringRotate = useTransform(scrollYProgress, [0, 1], [0, prefersReducedMotion ? 0 : 28]);

  const count = slides.length;
  const safeIndex = activeIndex % count;
  const activeSlide = slides[safeIndex];

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev + 1) % count);
  }, [count]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setActiveIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  const intervalMs = Math.max(4000, config.intervalMs || 7000);
  const shouldAutoplay =
    config.autoplay && !(config.pauseOnHover && isHovered) && !prefersReducedMotion && count > 1;

  useEffect(() => {
    if (!shouldAutoplay) return;
    const timer = window.setInterval(goNext, intervalMs);
    return () => window.clearInterval(timer);
  }, [shouldAutoplay, intervalMs, goNext]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') goNext();
    if (e.key === 'ArrowLeft') goPrev();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    if (Math.abs(delta) > 48) {
      if (delta < 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
  };

  const transitionSeconds = prefersReducedMotion ? 0.01 : 0.9;

  return (
    <section
      ref={sectionRef}
      className="relative w-full min-h-[450px] sm:min-h-[640px] lg:min-h-[680px] flex flex-col justify-between bg-[#FAFBFC] overflow-hidden select-none border-b border-[#E6EBF1]"
      aria-roledescription="carousel"
      aria-label="Featured Industrial Categories"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Background media layer extending full-bleed right under the overlaid header */}
      <motion.div
        style={{ y: mediaY, scale: mediaScale }}
        className="absolute inset-0 will-change-transform"
      >
        <AnimatePresence mode="sync">
          <motion.div
            key={activeSlide.id}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 1.07 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: transitionSeconds, ease: EASE_OUT_EXPO }}
            className="absolute inset-0"
          >
            {activeSlide.mediaType === 'VIDEO' && activeSlide.videoUrl ? (
              <video
                autoPlay
                muted
                loop
                playsInline
                poster={activeSlide.videoPosterUrl || activeSlide.desktopImageUrl}
                className="w-full h-full object-cover object-right"
              >
                <source src={activeSlide.videoUrl} />
              </video>
            ) : activeSlide.mobileImageUrl && activeSlide.mobileImageUrl !== activeSlide.desktopImageUrl ? (
              <>
                <SafeImage
                  src={activeSlide.desktopImageUrl}
                  alt={activeSlide.headline}
                  priority
                  className="hidden md:block w-full h-full object-cover object-right"
                />
                <SafeImage
                  src={activeSlide.mobileImageUrl}
                  alt={activeSlide.headline}
                  priority
                  className="md:hidden w-full h-full object-cover object-[74%_center]"
                />
              </>
            ) : (
              <SafeImage
                src={activeSlide.desktopImageUrl}
                alt={activeSlide.headline}
                priority
                className="w-full h-full object-cover object-[74%_center] md:object-right"
              />
            )}

            {/* Soft porcelain scrims: left copy clarity + top header legibility directly over banner */}
            <div
              className="absolute inset-0 bg-gradient-to-r from-[#FAFBFC] via-[#FAFBFC]/85 to-transparent md:via-[#FAFBFC]/68"
              style={
                typeof activeSlide.overlayOpacity === 'number' &&
                Math.abs(activeSlide.overlayOpacity - 0.72) > 0.04 &&
                Math.abs(activeSlide.overlayOpacity - 0.75) > 0.04
                  ? { opacity: Math.max(0.1, Math.min(1, activeSlide.overlayOpacity / 0.72)) }
                  : undefined
              }
            />
            <div className="absolute inset-0 bg-gradient-to-b from-white/75 via-transparent to-[#FAFBFC]/45 h-full" />
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Subtle architectural rotating orbit arc echoing the MRC global emblem */}
      <motion.svg
        aria-hidden="true"
        style={{ rotate: ringRotate }}
        viewBox="0 0 600 600"
        fill="none"
        className="hidden lg:block pointer-events-none absolute -right-40 top-1/2 -translate-y-1/2 w-[560px] h-[560px] opacity-[0.16] z-[1]"
      >
        <circle cx="300" cy="300" r="245" stroke="#1A4378" strokeWidth="1" strokeDasharray="6 10" />
        <ellipse cx="300" cy="300" rx="220" ry="96" transform="rotate(-28 300 300)" stroke="#C89028" strokeWidth="1.2" />
        <ellipse cx="300" cy="300" rx="210" ry="86" transform="rotate(34 300 300)" stroke="#C93E3C" strokeWidth="1" />
      </motion.svg>

      {/* Foreground Copy with crisp masked entrance & scroll parallax */}
      <motion.div
        style={{ y: copyY, opacity: copyOpacity }}
        className="relative z-10 w-full flex-1 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-[84px] sm:pt-[118px] pb-4 sm:pb-8 flex flex-col justify-center will-change-transform"
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeSlide.id}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -16 }}
            transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
            className={`max-w-[650px] ${
              activeSlide.textAlignment === 'center' ? 'mx-auto text-center' : 'text-left'
            }`}
          >
            {activeSlide.label && (
              <motion.p
                initial={prefersReducedMotion ? {} : { opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.55, delay: 0.05, ease: EASE_OUT_EXPO }}
                className="inline-flex items-center gap-2.5 sm:gap-3 text-[11px] sm:text-[0.8125rem] font-semibold tracking-[0.15em] uppercase text-[#8A6017] mb-3 sm:mb-5"
              >
                <span className="w-7 sm:w-10 h-[1.5px] bg-[#C89028]" aria-hidden="true" />
                <span>{activeSlide.label}</span>
              </motion.p>
            )}

            <div className="overflow-hidden pt-1 pb-2 sm:pb-3 -mb-2">
              <motion.h1
                initial={prefersReducedMotion ? {} : { y: '104%' }}
                animate={{ y: '0%' }}
                transition={{ duration: 0.72, delay: 0.1, ease: EASE_OUT_EXPO }}
                className="font-display text-[1.95rem] sm:text-[clamp(2.4rem,4.6vw,4.6rem)] leading-[1.12] tracking-[-0.02em] font-medium text-[#182230]"
              >
                {activeSlide.headline}
              </motion.h1>
            </div>

            <motion.p
              initial={prefersReducedMotion ? {} : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.24, ease: EASE_OUT_EXPO }}
              className="mt-3.5 sm:mt-6 text-[0.94rem] sm:text-[1.125rem] leading-relaxed text-[#4B5868] max-w-[510px]"
            >
              {activeSlide.description}
            </motion.p>

            {((activeSlide.primaryCtaLabel && activeSlide.primaryCtaLink) ||
              (activeSlide.secondaryCtaLabel && activeSlide.secondaryCtaLink)) && (
              <motion.div
                initial={prefersReducedMotion ? {} : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.34, ease: EASE_OUT_EXPO }}
                className={`mt-5 sm:mt-8 flex flex-wrap items-center gap-3 ${
                  activeSlide.textAlignment === 'center' ? 'justify-center' : 'justify-start'
                }`}
              >
                {activeSlide.primaryCtaLabel && activeSlide.primaryCtaLink && (
                  <Link to={activeSlide.primaryCtaLink} className="btn-primary group">
                    <span>{activeSlide.primaryCtaLabel}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                )}
                {activeSlide.secondaryCtaLabel && activeSlide.secondaryCtaLink && (
                  <Link to={activeSlide.secondaryCtaLink} className="btn-secondary">
                    <span>{activeSlide.secondaryCtaLabel}</span>
                  </Link>
                )}
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Bottom clickable slide progress indicators in normal flow (zero overlap with CTA button) */}
      {count > 1 && (
        <div
          className="relative z-20 w-full pt-4 pb-6 sm:pb-8"
          aria-label="Banner slide navigation"
        >
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="inline-flex items-center gap-2.5" role="tablist" aria-label="Slides">
              {slides.map((slide, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Go to slide ${idx + 1}: ${slide.label || slide.headline}`}
                    onClick={() => setActiveIndex(idx)}
                    className="py-2 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4378] rounded-sm"
                  >
                    <span
                      className={`block h-[2.5px] rounded-full transition-all duration-300 ${
                        isActive
                          ? 'w-16 bg-gradient-to-r from-[#1A4378] via-[#C89028] to-[#C93E3C]'
                          : 'w-8 bg-[#182230]/25 group-hover:bg-[#182230]/50'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
