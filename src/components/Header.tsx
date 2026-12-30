import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  Menu,
  Package,
  Wrench,
  X,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../lib/appContext.tsx';
import { BrandMark } from './BrandMark.tsx';

const SPRING_LIVELY = { type: 'spring' as const, stiffness: 420, damping: 28, mass: 0.8 };
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const Header: React.FC = () => {
  const { bootstrap, quoteCount } = useApp();
  const location = useLocation();
  const isHome = location.pathname === '/';

  const [scrolled, setScrolled] = useState(false);
  const [offeringsOpen, setOfferingsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileOfferingsOpen, setMobileOfferingsOpen] = useState(true);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);

  const closeTimerRef = useRef<number | null>(null);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 30,
    restDelta: 0.001,
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOfferingsOpen(false);
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOfferingsOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openOfferings = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setHoveredNav('offerings');
    setOfferingsOpen(true);
  };

  const scheduleCloseOfferings = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setOfferingsOpen(false);
      setHoveredNav(null);
    }, 140);
  };

  const isProductsActive = location.pathname.startsWith('/products');
  const isServicesActive = location.pathname.startsWith('/services');
  const isOfferingsActive = isProductsActive || isServicesActive;
  const isQuoteActive =
    location.pathname.startsWith('/request-quote') || location.pathname.startsWith('/quote-list');

  const solidSurface = !isHome || scrolled;

  const activeKey = offeringsOpen
    ? 'offerings'
    : hoveredNav || (isOfferingsActive ? 'offerings' : isQuoteActive ? 'quote' : isHome ? 'home' : null);

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
          solidSurface
            ? 'bg-[#FAFBFC]/94 backdrop-blur-xl border-b border-[#DCE3EC] shadow-[0_12px_32px_-22px_rgba(24,34,48,0.2)]'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div
          className={`max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-10 flex items-center justify-between gap-4 sm:gap-6 transition-all duration-300 ${
            scrolled ? 'h-[54px] sm:h-[62px]' : 'h-[58px] sm:h-[72px]'
          }`}
        >
          {/* Left: Official Logo */}
          <motion.div whileHover={{ scale: 1.025 }} whileTap={{ scale: 0.98 }} transition={SPRING_LIVELY}>
            <Link
              to="/"
              className="shrink-0 whitespace-nowrap focus-visible:rounded-sm flex items-center"
              aria-label="MRC International FZE Home"
            >
              <BrandMark
                logoText={bootstrap?.theme.logoText || 'MRC International FZE'}
                logoImageUrl={bootstrap?.theme.logoImageUrl}
                compact={scrolled}
              />
            </Link>
          </motion.div>

          {/* Centre: Home, Our Offerings (hover simple dropdown), Request for Quote */}
          <nav
            className="hidden lg:flex items-center gap-1.5"
            aria-label="Primary Navigation"
            onMouseLeave={() => setHoveredNav(null)}
          >
            <Link
              to="/"
              onMouseEnter={() => {
                if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
                setOfferingsOpen(false);
                setHoveredNav('home');
              }}
              className={`relative px-5 h-[38px] inline-flex items-center justify-center rounded-full text-[0.92rem] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeKey === 'home' ? 'text-[#1A4378]' : 'text-[#243244] hover:text-[#182230]'
              }`}
            >
              {activeKey === 'home' && (
                <motion.span
                  layoutId="navKineticSurface"
                  transition={SPRING_LIVELY}
                  className={`absolute inset-0 rounded-full ${
                    solidSurface
                      ? 'bg-[#EDF2F8] border border-[#1A4378]/15'
                      : 'bg-white/80 backdrop-blur-md border border-white/85 shadow-sm'
                  }`}
                />
              )}
              <span className="relative z-10">Home</span>
            </Link>

            {/* Hover-activated simple Our Offerings Dropdown */}
            <div
              className="relative"
              onMouseEnter={openOfferings}
              onMouseLeave={scheduleCloseOfferings}
            >
              <Link
                to="/products"
                onFocus={openOfferings}
                aria-expanded={offeringsOpen}
                aria-haspopup="menu"
                className={`relative px-5 h-[38px] inline-flex items-center justify-center gap-1.5 rounded-full text-[0.92rem] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeKey === 'offerings' ? 'text-[#1A4378]' : 'text-[#243244] hover:text-[#182230]'
                }`}
              >
                {activeKey === 'offerings' && (
                  <motion.span
                    layoutId="navKineticSurface"
                    transition={SPRING_LIVELY}
                    className={`absolute inset-0 rounded-full ${
                      solidSurface
                        ? 'bg-[#EDF2F8] border border-[#1A4378]/15'
                        : 'bg-white/80 backdrop-blur-md border border-white/85 shadow-sm'
                    }`}
                  />
                )}
                <span className="relative z-10">Our Offerings</span>
                <motion.span
                  animate={{ rotate: offeringsOpen ? 180 : 0 }}
                  transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  className="relative z-10 inline-flex"
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-colors ${
                      offeringsOpen ? 'text-[#C93E3C]' : 'text-[#C89028]'
                    }`}
                    strokeWidth={2.2}
                  />
                </motion.span>
              </Link>

              <AnimatePresence>
                {offeringsOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    role="menu"
                    className="absolute left-1/2 -translate-x-1/2 top-full pt-2.5 w-[228px]"
                  >
                    <div className="bg-white rounded-[10px] border border-[#DCE3EC] shadow-[0_18px_40px_-14px_rgba(24,34,48,0.2)] p-1.5">
                      <Link
                        to="/products"
                        role="menuitem"
                        onClick={() => setOfferingsOpen(false)}
                        className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[7px] text-[0.9rem] font-semibold text-[#182230] hover:bg-[#EDF2F8] hover:text-[#1A4378] transition-colors"
                      >
                        <span className="flex items-center gap-2.5">
                          <Package className="w-4 h-4 text-[#1A4378]" strokeWidth={1.85} />
                          <span>Products</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-[#1A4378]" />
                      </Link>
                      <Link
                        to="/services"
                        role="menuitem"
                        onClick={() => setOfferingsOpen(false)}
                        className="group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[7px] text-[0.9rem] font-semibold text-[#182230] hover:bg-[#FCF5E7] hover:text-[#8A6017] transition-colors"
                      >
                        <span className="flex items-center gap-2.5">
                          <Wrench className="w-4 h-4 text-[#C89028]" strokeWidth={1.85} />
                          <span>Our Services</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-[#C89028]" />
                      </Link>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <Link
              to="/request-quote"
              onMouseEnter={() => {
                if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
                setOfferingsOpen(false);
                setHoveredNav('quote');
              }}
              className={`relative px-5 h-[38px] inline-flex items-center justify-center rounded-full text-[0.92rem] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeKey === 'quote' ? 'text-[#1A4378]' : 'text-[#243244] hover:text-[#182230]'
              }`}
            >
              {activeKey === 'quote' && (
                <motion.span
                  layoutId="navKineticSurface"
                  transition={SPRING_LIVELY}
                  className={`absolute inset-0 rounded-full ${
                    solidSurface
                      ? 'bg-[#EDF2F8] border border-[#1A4378]/15'
                      : 'bg-white/80 backdrop-blur-md border border-white/85 shadow-sm'
                  }`}
                />
              )}
              <span className="relative z-10">
                Request for Quote
                {quoteCount > 0 && (
                  <span className="ml-1.5 text-[#C93E3C] tabular-nums">({quoteCount})</span>
                )}
              </span>
            </Link>
          </nav>

          {/* Right: Let's Talk + Mobile toggle */}
          <div className="flex items-center gap-2.5 shrink-0">
            <motion.div
              whileHover={{ y: -1.5 }}
              whileTap={{ scale: 0.97 }}
              transition={SPRING_LIVELY}
              className="hidden sm:block"
            >
              <Link
                to="/lets-talk"
                className="group relative inline-flex items-center gap-2 min-h-[40px] px-5 py-2 rounded-full bg-[#1A4378] text-white text-[0.875rem] font-semibold whitespace-nowrap overflow-hidden shadow-[0_8px_20px_-10px_rgba(26,67,120,0.55)]"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-[#1A4378] via-[#225699] to-[#C93E3C] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                />
                <span className="relative z-10">Let&apos;s Talk</span>
                <ArrowRight className="relative z-10 w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
              </Link>
            </motion.div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className={`lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer ${
                solidSurface
                  ? 'border-[#DCE3EC] bg-[#FAFBFC] text-[#182230] hover:bg-[#EDF2F8]'
                  : 'border-white/75 bg-white/75 backdrop-blur-md text-[#182230] hover:bg-white'
              }`}
            >
              <Menu className="w-[18px] h-[18px] sm:w-5 sm:h-5" strokeWidth={1.85} />
            </motion.button>
          </div>
        </div>

        {/* Full-Width Scroll Progress Hairline */}
        <motion.div
          aria-hidden="true"
          style={{ scaleX: smoothProgress, transformOrigin: '0% 50%' }}
          className={`absolute bottom-[-1px] left-0 right-0 h-[2px] bg-gradient-to-r from-[#1A4378] via-[#C89028] to-[#C93E3C] pointer-events-none transition-opacity duration-300 ${
            solidSurface ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </header>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile Navigation">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="absolute inset-0 bg-[#182230]/40 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
              className="absolute top-0 right-0 bottom-0 w-full max-w-[320px] bg-white border-l border-[#DCE3EC] flex flex-col justify-between p-5 overflow-y-auto shadow-[-24px_0_54px_rgba(24,34,48,0.18)]"
            >
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[#E6EBF1]">
                  <BrandMark
                    logoText={bootstrap?.theme.logoText || 'MRC International FZE'}
                    logoImageUrl={bootstrap?.theme.logoImageUrl}
                    compact
                  />
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close menu"
                    className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#182230] hover:bg-[#F3F5F8]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="mt-5 flex flex-col gap-1" aria-label="Mobile Links">
                  <Link
                    to="/"
                    onClick={() => setMobileOpen(false)}
                    className={`min-h-[46px] px-3.5 rounded-lg flex items-center text-base font-semibold transition-colors ${
                      isHome ? 'bg-[#EDF2F8] text-[#1A4378]' : 'text-[#182230] hover:bg-[#F3F5F8]'
                    }`}
                  >
                    Home
                  </Link>

                  <button
                    type="button"
                    onClick={() => setMobileOfferingsOpen((v) => !v)}
                    aria-expanded={mobileOfferingsOpen}
                    className="min-h-[46px] px-3.5 rounded-lg flex items-center justify-between text-base font-semibold text-[#182230] hover:bg-[#F3F5F8]"
                  >
                    <span>Our Offerings</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        mobileOfferingsOpen ? 'rotate-180 text-[#C93E3C]' : 'text-[#C89028]'
                      }`}
                    />
                  </button>

                  {mobileOfferingsOpen && (
                    <div className="pl-4 flex flex-col gap-1 pb-1">
                      <Link
                        to="/products"
                        onClick={() => setMobileOpen(false)}
                        className="min-h-[42px] px-3.5 rounded-lg flex items-center gap-2.5 text-[0.9375rem] text-[#4B5868] hover:bg-[#EDF2F8] hover:text-[#1A4378]"
                      >
                        <Package className="w-4 h-4 text-[#1A4378]" />
                        Products
                      </Link>
                      <Link
                        to="/services"
                        onClick={() => setMobileOpen(false)}
                        className="min-h-[42px] px-3.5 rounded-lg flex items-center gap-2.5 text-[0.9375rem] text-[#4B5868] hover:bg-[#FCF5E7] hover:text-[#8A6017]"
                      >
                        <Wrench className="w-4 h-4 text-[#C89028]" />
                        Our Services
                      </Link>
                    </div>
                  )}

                  <Link
                    to="/request-quote"
                    onClick={() => setMobileOpen(false)}
                    className={`min-h-[46px] px-3.5 rounded-lg flex items-center justify-between text-base font-semibold transition-colors ${
                      isQuoteActive ? 'bg-[#EDF2F8] text-[#1A4378]' : 'text-[#182230] hover:bg-[#F3F5F8]'
                    }`}
                  >
                    <span>Request for Quote</span>
                    {quoteCount > 0 && (
                      <span className="text-sm font-bold text-[#C93E3C] tabular-nums">({quoteCount})</span>
                    )}
                  </Link>
                </nav>
              </div>

              <div className="pt-5 border-t border-[#E6EBF1]">
                <Link
                  to="/lets-talk"
                  onClick={() => setMobileOpen(false)}
                  className="btn-primary !rounded-full w-full"
                >
                  Let&apos;s Talk
                </Link>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
