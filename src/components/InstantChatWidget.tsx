import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowUpRight, Mail, MessageCircle, Phone, Send, X } from 'lucide-react';
import { resolveQuickConnect, resolveSiteUiCopy } from '../../shared/defaults.ts';
import { safeExternalHref } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const InstantChatWidget: React.FC = () => {
  const { bootstrap } = useApp();
  const prefersReducedMotion = useReducedMotion();
  const qc = resolveQuickConnect(bootstrap?.settings.quickConnect);
  const qcUi = resolveSiteUiCopy(bootstrap?.settings.uiCopy).quickConnectUi;

  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState(qc.defaultMessage);

  useEffect(() => {
    setMessage(qc.defaultMessage);
  }, [qc.defaultMessage]);

  if (!qc.enabled) {
    return null;
  }

  const hasWhatsApp = qc.whatsappNumber.trim().length > 0;
  const hasEmail = qc.email.trim().length > 0;
  const hasMobile = qc.mobile.trim().length > 0 || qc.mobileHref.trim().length > 0;

  const waHref = hasWhatsApp
    ? `https://wa.me/${qc.whatsappNumber}?text=${encodeURIComponent(message.trim() || qc.defaultMessage)}`
    : '';
  const mobileHref = qc.mobileHref.trim() || (qc.mobile ? `tel:${qc.mobile.replace(/[^\d+]/g, '')}` : '');

  return (
    <div className="fixed bottom-3.5 right-3.5 sm:bottom-6 sm:right-6 z-50 flex flex-col items-end gap-2.5 sm:gap-3 pointer-events-none no-print">
      <AnimatePresence>
        {open && (
          <motion.div
            key="quick-connect-panel"
            role="dialog"
            aria-label={qc.title}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="pointer-events-auto w-[calc(100vw-1.75rem)] max-w-[318px] sm:max-w-[338px] rounded-[14px] bg-[var(--color-surface)] border border-[var(--color-border)] shadow-[0_26px_60px_-20px_rgba(24,34,48,0.24),0_6px_18px_-8px_rgba(24,34,48,0.08)] overflow-hidden"
          >
            <div
              aria-hidden="true"
              className="h-[3px] w-full bg-gradient-to-r from-[var(--color-navy)] via-[var(--color-gold)] to-[#1E8E5A]"
            />

            <div className="bg-[var(--color-surface)] px-4 py-3.5 border-b border-[var(--color-border)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-9 h-9 rounded-[9px] bg-[#1E8E5A] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-6px_rgba(30,142,90,0.6)]">
                  <MessageCircle className="w-[18px] h-[18px]" strokeWidth={2} />
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-white"
                  />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-[1.02rem] font-semibold text-[var(--color-ink)] leading-tight truncate">
                    {qc.title}
                  </p>
                  <p className="text-[11px] font-medium text-[#1E8E5A] truncate mt-0.5">
                    {qc.statusText}
                    {qc.whatsappDisplay ? (
                      <span className="text-[var(--color-text-muted)] tabular-nums"> · {qc.whatsappDisplay}</span>
                    ) : null}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={`Close ${qc.title}`}
                className="w-8 h-8 rounded-[8px] inline-flex items-center justify-center text-[var(--color-text-muted)] hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-ink)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-[var(--color-bg)] space-y-3.5">
              <p className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[10px] px-3.5 py-2.5 text-[0.83rem] leading-relaxed text-[var(--color-text-secondary)]">
                {qc.greeting}
              </p>

              {qc.topics.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {qc.topics.map((topic) => {
                    const isSelected = message === topic.text;
                    return (
                      <button
                        key={topic.id || topic.label}
                        type="button"
                        onClick={() => setMessage(topic.text)}
                        className={`text-left px-3 py-2 rounded-[8px] border text-xs font-semibold transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-[var(--color-navy-tint)] border-[var(--color-navy)]/35 text-[var(--color-navy)]'
                            : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-navy)]/30 hover:text-[var(--color-ink)]'
                        }`}
                      >
                        <span>{topic.label}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 opacity-55 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <label htmlFor="quick-connect-msg" className="sr-only">
                  Your message
                </label>
                <textarea
                  id="quick-connect-msg"
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={qcUi.messagePlaceholder}
                  className="w-full px-3 py-2 rounded-[8px] bg-[var(--color-surface)] border border-[var(--color-border)] text-[0.84rem] text-[var(--color-ink)] placeholder:text-[var(--color-text-muted)] focus:outline-none focus:border-[var(--color-navy)] focus:ring-2 focus:ring-[var(--color-navy)]/12 resize-none"
                />
              </div>

              {hasWhatsApp && (
                <a
                  href={safeExternalHref(waHref)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="w-full min-h-[42px] px-4 py-2 rounded-[8px] bg-[#1E8E5A] hover:bg-[#17754A] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-[0_10px_22px_-10px_rgba(30,142,90,0.48)]"
                >
                  <Send className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>{qcUi.whatsappButton}</span>
                </a>
              )}

              {(hasEmail || hasMobile) && (
                <div className={`grid gap-2 ${hasEmail && hasMobile ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {hasMobile && (
                    <a
                      href={safeExternalHref(mobileHref)}
                      className="min-h-[38px] px-3 py-1.5 rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-navy)]/40 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5 text-[var(--color-navy)] shrink-0" />
                      <span className="truncate">{qc.mobile || qcUi.callMobileFallback}</span>
                    </a>
                  )}
                  {hasEmail && (
                    <a
                      href={`mailto:${qc.email}`}
                      className="min-h-[38px] px-3 py-1.5 rounded-[8px] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:border-[var(--color-navy)]/40 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Mail className="w-3.5 h-3.5 text-[var(--color-gold)] shrink-0" />
                      <span className="truncate">{qcUi.emailButton}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? `Close ${qc.title}` : `Open ${qc.title}`}
        whileHover={prefersReducedMotion ? undefined : { y: -2 }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
        className={`pointer-events-auto group relative inline-flex items-center gap-2.5 sm:gap-3 h-[44px] sm:h-[54px] pl-1.5 sm:pl-2 pr-3 sm:pr-4 rounded-full backdrop-blur-xl border transition-all cursor-pointer ${
          open
            ? 'bg-[#182230] text-white border-[#182230] shadow-[0_16px_38px_-12px_rgba(24,34,48,0.42)]'
            : 'bg-white/95 text-[#182230] border-[#DCE3EC] shadow-[0_14px_34px_-10px_rgba(24,34,48,0.18),0_4px_12px_-4px_rgba(24,34,48,0.06)] hover:border-[#1A4378]/35 hover:shadow-[0_18px_40px_-10px_rgba(24,34,48,0.24)]'
        }`}
      >
        <span
          className={`relative flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full shrink-0 transition-colors ${
            open ? 'bg-white/15 text-white' : 'bg-[#1E8E5A] text-white shadow-[0_6px_16px_-4px_rgba(30,142,90,0.58)]'
          }`}
        >
          {!prefersReducedMotion && !open && (
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-[#1E8E5A] animate-ping opacity-20"
            />
          )}
          {open ? (
            <X className="w-3.5 h-3.5 sm:w-4 sm:h-4 relative z-10" strokeWidth={2.2} />
          ) : (
            <MessageCircle className="w-4 h-4 sm:w-[19px] sm:h-[19px] relative z-10" strokeWidth={2.1} />
          )}
        </span>

        <span className="flex flex-col items-start leading-tight whitespace-nowrap text-left">
          <span
            className={`text-[0.82rem] sm:text-[0.94rem] font-semibold tracking-[-0.01em] ${
              open ? 'text-white' : 'text-[#182230]'
            }`}
          >
            {qc.title}
          </span>
          {!open && (
            <span className="mt-0.5 inline-flex items-center gap-1 sm:gap-1.5 text-[0.65rem] sm:text-[0.7rem] font-medium text-[#1E8E5A]">
              <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#1E8E5A]" />
              <span>{qc.statusText}</span>
            </span>
          )}
        </span>

        {!open && (
          <ArrowUpRight
            className="w-3 h-3 sm:w-3.5 sm:h-3.5 ml-0.5 sm:ml-1.5 text-[#8C98A7] group-hover:text-[#1A4378] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
            strokeWidth={2}
          />
        )}
      </motion.button>
    </div>
  );
};
