import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  ExternalLink,
  Menu,
  Package,
  Wrench,
  X,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { normalizeHeaderNavigation } from '../../shared/navigation.ts';
import type { NavigationItem } from '../../shared/types.ts';
import { safeExternalHref } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';
import { BrandMark } from './BrandMark.tsx';

const SPRING_LIVELY = { type: 'spring' as const, stiffness: 420, damping: 28, mass: 0.8 };
const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function isExternalUrl(url: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(url.trim());
}

export const Header: React.FC = () => {
  const { bootstrap, quoteCount } = useApp();
  const location = useLocation();
  const isHome = location.pathname === '/';

  const [scrolled, setScrolled] = useState(false);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpandedIds, setMobileExpandedIds] = useState<Record<string, boolean>>({});
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);

  const closeTimerRef = useRef<number | null>(null);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 30,
    restDelta: 0.001,
  });

  const { primaryItems, ctaItems } = useMemo(
    () => normalizeHeaderNavigation(bootstrap?.navigation),
    [bootstrap?.navigation]
  );

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpenDropdownId(null);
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
        setOpenDropdownId(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openDropdown = (id: string) => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setHoveredNav(id);
    setOpenDropdownId(id);
  };

  const scheduleCloseDropdown = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setOpenDropdownId(null);
      setHoveredNav(null);
    }, 140);
  };

  const isPathMatch = (url: string) => {
    if (!url.startsWith('/')) return false;
    if (url === '/') return location.pathname === '/';
    if (url === '/request-quote') {
      return location.pathname.startsWith('/request-quote') || location.pathname.startsWith('/quote-list');
    }
    return location.pathname.startsWith(url);
  };

  const hasHero = (bootstrap?.banners?.length || 0) > 0;
  const solidSurface = !isHome || scrolled || !hasHero;

  const matchedActiveId = useMemo(() => {
    for (const entry of primaryItems) {
      if (entry.children.some((child) => isPathMatch(child.url))) return entry.item.id;
      if (isPathMatch(entry.item.url)) return entry.item.id;
    }
    return null;
  }, [primaryItems, location.pathname]);

  const activeKey = openDropdownId || hoveredNav || matchedActiveId;

  const renderNavIcon = (item: NavigationItem) => {
    if (item.url.startsWith('/products')) {
      return <Package className="w-4 h-4 text-[var(--color-navy)]" strokeWidth={1.85} />;
    }
    if (item.url.startsWith('/services')) {
      return <Wrench className="w-4 h-4 text-[var(--color-gold)]" strokeWidth={1.85} />;
    }
    if (isExternalUrl(item.url) || item.openInNewTab) {
      return <ExternalLink className="w-4 h-4 text-[var(--color-text-muted)]" strokeWidth={1.85} />;
    }
    return <ArrowRight className="w-4 h-4 text-[var(--color-navy)]" strokeWidth={1.85} />;
  };

  const renderLinkContent = (item: NavigationItem) => (
    <>
      <span>{item.label}</span>
      {item.url === '/request-quote' && quoteCount > 0 && (
        <span className="ml-1.5 text-[#C93E3C] tabular-nums">({quoteCount})</span>
      )}
    </>
  );

  const renderSmartLink = (
    item: NavigationItem,
    className: string,
    children: React.ReactNode,
    extraProps?: {
      role?: string;
      onClick?: () => void;
      onMouseEnter?: () => void;
      onFocus?: () => void;
      'aria-expanded'?: boolean;
      'aria-haspopup'?: 'menu';
    }
  ) => {
    const external = isExternalUrl(item.url) || item.openInNewTab;
    if (external) {
      return (
        <a
          href={safeExternalHref(item.url)}
          target={item.openInNewTab || isExternalUrl(item.url) ? '_blank' : undefined}
          rel={item.openInNewTab || isExternalUrl(item.url) ? 'noopener noreferrer' : undefined}
          className={className}
          {...extraProps}
        >
          {children}
        </a>
      );
    }
    return (
      <Link to={item.url} className={className} {...extraProps}>
        {children}
      </Link>
    );
  };

  const toggleMobileGroup = (id: string) => {
    setMobileExpandedIds((prev) => ({
      ...prev,
      [id]: prev[id] === undefined ? false : !prev[id],
    }));
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
          solidSurface
            ? 'bg-[var(--color-bg)]/94 backdrop-blur-xl border-b border-[var(--color-border)] shadow-[0_12px_32px_-22px_rgba(24,34,48,0.2)]'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div
          className={`max-w-[1440px] mx-auto px-3.5 sm:px-6 lg:px-10 flex items-center justify-between gap-4 sm:gap-6 transition-all duration-300 ${
            scrolled ? 'h-[54px] sm:h-[62px]' : 'h-[58px] sm:h-[72px]'
          }`}
        >
          <motion.div whileHover={{ scale: 1.025 }} whileTap={{ scale: 0.98 }} transition={SPRING_LIVELY}>
            <Link
              to="/"
              className="shrink-0 whitespace-nowrap focus-visible:rounded-sm flex items-center"
              aria-label={`${bootstrap?.theme.logoText || 'MRC International FZE'} Home`}
            >
              <BrandMark compact={scrolled} />
            </Link>
          </motion.div>

          <nav
            className="hidden lg:flex items-center gap-1.5"
            aria-label="Primary Navigation"
            onMouseLeave={() => setHoveredNav(null)}
          >
            {primaryItems.map(({ item, children }) => {
              const hasChildren = children.length > 0;
              const isActive = activeKey === item.id;
              const isOpen = openDropdownId === item.id;

              const pillClass = `relative px-5 h-[38px] inline-flex items-center justify-center gap-1.5 rounded-full text-[0.92rem] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'text-[var(--color-navy)]'
                  : 'text-[var(--color-ink)]/85 hover:text-[var(--color-ink)]'
              }`;

              const activeBackdrop = isActive ? (
                <motion.span
                  layoutId="navKineticSurface"
                  transition={SPRING_LIVELY}
                  className={`absolute inset-0 rounded-full ${
                    solidSurface
                      ? 'bg-[var(--color-navy-tint)] border border-[var(--color-navy)]/15'
                      : 'bg-white/80 backdrop-blur-md border border-white/85 shadow-sm'
                  }`}
                />
              ) : null;

              if (!hasChildren) {
                return (
                  <React.Fragment key={item.id}>
                    {renderSmartLink(
                      item,
                      pillClass,
                      <>
                        {activeBackdrop}
                        <span className="relative z-10 inline-flex items-center">
                          {renderLinkContent(item)}
                        </span>
                      </>,
                      {
                        onMouseEnter: () => {
                          if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
                          setOpenDropdownId(null);
                          setHoveredNav(item.id);
                        },
                      }
                    )}
                  </React.Fragment>
                );
              }

              return (
                <div
                  key={item.id}
                  className="relative"
                  onMouseEnter={() => openDropdown(item.id)}
                  onMouseLeave={scheduleCloseDropdown}
                >
                  {renderSmartLink(
                    item,
                    pillClass,
                    <>
                      {activeBackdrop}
                      <span className="relative z-10">{item.label}</span>
                      <motion.span
                        animate={{ rotate: isOpen ? 180 : 0 }}
                        transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                        className="relative z-10 inline-flex"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-colors ${
                            isOpen ? 'text-[#C93E3C]' : 'text-[var(--color-gold)]'
                          }`}
                          strokeWidth={2.2}
                        />
                      </motion.span>
                    </>,
                    {
                      onFocus: () => openDropdown(item.id),
                      'aria-expanded': isOpen,
                      'aria-haspopup': 'menu',
                    }
                  )}

                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.97 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        role="menu"
                        className="absolute left-1/2 -translate-x-1/2 top-full pt-2.5 w-[240px]"
                      >
                        <div className="bg-[var(--color-surface)] rounded-[10px] border border-[var(--color-border)] shadow-[0_18px_40px_-14px_rgba(24,34,48,0.2)] p-1.5">
                          {children.map((child) => (
                            <React.Fragment key={child.id}>
                              {renderSmartLink(
                                child,
                                'group flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[7px] text-[0.9rem] font-semibold text-[var(--color-ink)] hover:bg-[var(--color-navy-tint)] hover:text-[var(--color-navy)] transition-colors',
                                <>
                                  <span className="flex items-center gap-2.5">
                                    {renderNavIcon(child)}
                                    <span>{child.label}</span>
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-[var(--color-navy)]" />
                                </>,
                                {
                                  role: 'menuitem',
                                  onClick: () => setOpenDropdownId(null),
                                }
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {ctaItems.map((cta) => (
              <motion.div
                key={cta.id}
                whileHover={{ y: -1.5 }}
                whileTap={{ scale: 0.97 }}
                transition={SPRING_LIVELY}
                className="hidden sm:block"
              >
                {renderSmartLink(
                  cta,
                  'group relative inline-flex items-center gap-2 min-h-[40px] px-5 py-2 rounded-full bg-[var(--color-navy)] text-white text-[0.875rem] font-semibold whitespace-nowrap overflow-hidden shadow-[0_8px_20px_-10px_rgba(26,67,120,0.55)]',
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-r from-[var(--color-navy)] via-[var(--color-navy-hover)] to-[#C93E3C] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                    />
                    <span className="relative z-10">{cta.label}</span>
                    <ArrowRight className="relative z-10 w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </>
                )}
              </motion.div>
            ))}

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className={`lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-full border inline-flex items-center justify-center transition-colors cursor-pointer ${
                solidSurface
                  ? 'border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:bg-[var(--color-navy-tint)]'
                  : 'border-white/75 bg-white/75 backdrop-blur-md text-[#182230] hover:bg-white'
              }`}
            >
              <Menu className="w-[18px] h-[18px] sm:w-5 sm:h-5" strokeWidth={1.85} />
            </motion.button>
          </div>
        </div>

        <motion.div
          aria-hidden="true"
          style={{ scaleX: smoothProgress, transformOrigin: '0% 50%' }}
          className={`absolute bottom-[-1px] left-0 right-0 h-[2px] bg-gradient-to-r from-[var(--color-navy)] via-[var(--color-gold)] to-[#C93E3C] pointer-events-none transition-opacity duration-300 ${
            solidSurface ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </header>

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
              className="absolute top-0 right-0 bottom-0 w-full max-w-[320px] bg-[var(--color-surface)] border-l border-[var(--color-border)] flex flex-col justify-between p-5 overflow-y-auto shadow-[-24px_0_54px_rgba(24,34,48,0.18)]"
            >
              <div>
                <div className="flex items-center justify-between pb-4 border-b border-[var(--color-border)]">
                  <BrandMark compact />
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close menu"
                    className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <nav className="mt-5 flex flex-col gap-1" aria-label="Mobile Links">
                  {primaryItems.map(({ item, children }) => {
                    const hasChildren = children.length > 0;
                    const expanded = mobileExpandedIds[item.id] !== false;
                    const active = isPathMatch(item.url);

                    if (!hasChildren) {
                      return (
                        <React.Fragment key={item.id}>
                          {renderSmartLink(
                            item,
                            `min-h-[46px] px-3.5 rounded-lg flex items-center justify-between text-base font-semibold transition-colors ${
                              active
                                ? 'bg-[var(--color-navy-tint)] text-[var(--color-navy)]'
                                : 'text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]'
                            }`,
                            renderLinkContent(item),
                            { onClick: () => setMobileOpen(false) }
                          )}
                        </React.Fragment>
                      );
                    }

                    return (
                      <div key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleMobileGroup(item.id)}
                          aria-expanded={expanded}
                          className="w-full min-h-[46px] px-3.5 rounded-lg flex items-center justify-between text-base font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-alt)]"
                        >
                          <span>{item.label}</span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              expanded ? 'rotate-180 text-[#C93E3C]' : 'text-[var(--color-gold)]'
                            }`}
                          />
                        </button>

                        {expanded && (
                          <div className="pl-4 flex flex-col gap-1 pb-1">
                            {children.map((child) => (
                              <React.Fragment key={child.id}>
                                {renderSmartLink(
                                  child,
                                  'min-h-[42px] px-3.5 rounded-lg flex items-center gap-2.5 text-[0.9375rem] text-[var(--color-text-secondary)] hover:bg-[var(--color-navy-tint)] hover:text-[var(--color-navy)]',
                                  <>
                                    {renderNavIcon(child)}
                                    <span>{child.label}</span>
                                  </>,
                                  { onClick: () => setMobileOpen(false) }
                                )}
                              </React.Fragment>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </nav>
              </div>

              {ctaItems.length > 0 && (
                <div className="pt-5 border-t border-[var(--color-border)] space-y-2">
                  {ctaItems.map((cta) => (
                    <React.Fragment key={cta.id}>
                      {renderSmartLink(cta, 'btn-primary !rounded-full w-full', cta.label, {
                        onClick: () => setMobileOpen(false),
                      })}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
