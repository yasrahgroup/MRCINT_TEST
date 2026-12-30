import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Minus, Plus, Trash2, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/appContext.tsx';
import { SafeImage } from './SafeImage.tsx';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';

export const QuoteDrawer: React.FC = () => {
  const {
    bootstrap,
    drawerOpen,
    setDrawerOpen,
    quoteItems,
    quoteCount,
    updateQuoteQuantity,
    removeFromQuote,
    clearQuote,
  } = useApp();
  const [confirmClear, setConfirmClear] = useState(false);
  const copy = resolveSiteUiCopy(bootstrap?.settings.uiCopy).quoteDrawer;

  useEffect(() => {
    if (!drawerOpen) {
      setConfirmClear(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen, setDrawerOpen]);

  return (
    <AnimatePresence>
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Quotation list drawer"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-[#182230]/35 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-[440px] h-full bg-[#FAFBFC] border-l border-[#C89028]/45 flex flex-col shadow-[-16px_0_48px_rgba(24,34,48,0.12)]"
          >
            {/* Header */}
            <div className="px-6 py-5 border-b border-[#DCE3EC] flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl text-[#182230]">{copy.heading}</h2>
                <p className="text-xs text-[#4B5868] mt-0.5 tabular-nums">
                  {quoteItems.length} product{quoteItems.length === 1 ? '' : 's'} · {quoteCount} total unit
                  {quoteCount === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close quote list"
                className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-[#182230] hover:bg-[#E8EDF3] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              {quoteItems.length === 0 ? (
                <div className="py-16 text-center">
                  <p className="font-display text-xl text-[#182230]">{copy.emptyHeading}</p>
                  <p className="text-sm text-[#4B5868] mt-2 max-w-xs mx-auto leading-relaxed">
                    {copy.emptyBody}
                  </p>
                  <Link
                    to="/products"
                    onClick={() => setDrawerOpen(false)}
                    className="btn-primary mt-6"
                  >
                    {copy.exploreProductsLabel}
                  </Link>
                </div>
              ) : (
                quoteItems.map((item) => (
                  <div
                    key={item.key}
                    className="flex gap-4 pb-4 border-b border-[#DCE3EC]/80 last:border-b-0"
                  >
                    <Link
                      to={`/products/${item.productSlug}`}
                      onClick={() => setDrawerOpen(false)}
                      className="w-20 h-20 rounded-lg overflow-hidden bg-[#E8EDF3] shrink-0 border border-[#DCE3EC]"
                    >
                      <SafeImage
                        src={item.imageUrl}
                        alt={item.productName}
                        fallbackTitle={item.productName}
                        className="w-full h-full object-cover"
                      />
                    </Link>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-[#8A6017]">{item.categoryName}</p>
                          <Link
                            to={`/products/${item.productSlug}`}
                            onClick={() => setDrawerOpen(false)}
                            className="block text-sm font-semibold text-[#182230] hover:text-[#C93E3C] truncate"
                          >
                            {item.productName}
                          </Link>
                          {item.modelLabel && (
                            <p className="text-xs text-[#4B5868] mt-0.5 truncate">{item.modelLabel}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromQuote(item.key)}
                          aria-label={`Remove ${item.productName}`}
                          className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[#657283] hover:text-[#C93E3C] hover:bg-[#EDF2F8]/60 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQuoteQuantity(item.key, Math.max(1, item.quantity - 1))}
                          disabled={item.quantity <= 1}
                          aria-label="Decrease quantity"
                          className="w-8 h-8 rounded-md border border-[#DCE3EC] bg-[#FFFFFF] inline-flex items-center justify-center text-[#182230] disabled:opacity-40 hover:bg-[#E8EDF3]/60 cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          step={1}
                          value={item.quantity}
                          aria-label={`Quantity for ${item.productName}`}
                          onChange={(e) => {
                            const next = Number.parseInt(e.target.value, 10);
                            if (Number.isInteger(next) && next >= 1) {
                              updateQuoteQuantity(item.key, next);
                            }
                          }}
                          className="w-16 h-8 text-center text-sm font-semibold tabular-nums border border-[#DCE3EC] bg-[#FFFFFF] rounded-md text-[#182230]"
                        />
                        <button
                          type="button"
                          onClick={() => updateQuoteQuantity(item.key, item.quantity + 1)}
                          aria-label="Increase quantity"
                          className="w-8 h-8 rounded-md border border-[#DCE3EC] bg-[#FFFFFF] inline-flex items-center justify-center text-[#182230] hover:bg-[#E8EDF3]/60 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            {quoteItems.length > 0 && (
              <div className="px-6 py-5 border-t border-[#DCE3EC] bg-[#F2F5F8] space-y-3">
                <p className="text-xs text-[#4B5868]">
                  {copy.noObligationNotice}
                </p>
                <Link
                  to="/request-quote"
                  onClick={() => setDrawerOpen(false)}
                  className="btn-primary w-full group"
                >
                  <span>{copy.proceedLabel}</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <Link
                    to="/quote-list"
                    onClick={() => setDrawerOpen(false)}
                    className="text-sm font-medium text-[#182230] hover:text-[#C93E3C] underline underline-offset-4"
                  >
                    {copy.reviewFullListLabel}
                  </Link>
                  {confirmClear ? (
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          clearQuote();
                          setConfirmClear(false);
                        }}
                        className="font-semibold text-[#B42318] hover:underline cursor-pointer"
                      >
                        Confirm clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="text-[#4B5868] hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="text-xs font-medium text-[#4B5868] hover:text-[#182230] cursor-pointer"
                    >
                      {copy.clearListLabel}
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
