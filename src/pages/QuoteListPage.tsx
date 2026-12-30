import React, { useEffect, useState } from 'react';
import { ArrowRight, Minus, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage.tsx';
import { useApp } from '../lib/appContext.tsx';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';

export const QuoteListPage: React.FC = () => {
  const { bootstrap, quoteItems, quoteCount, updateQuoteQuantity, removeFromQuote, clearQuote } = useApp();
  const [confirmClear, setConfirmClear] = useState(false);
  const copy = resolveSiteUiCopy(bootstrap?.settings.uiCopy).quoteList;

  useEffect(() => {
    document.title = `${copy.heading} | ${bootstrap?.settings.companyName || 'MRC International'}`;
  }, [copy.heading, bootstrap?.settings.companyName]);

  return (
    <main className="pt-[72px] min-h-screen bg-transparent">
      <section className="bg-[#F2F5F8] border-b border-[#DCE3EC] py-8 sm:py-10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10">
          <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-[#4B5868] mb-4 flex items-center gap-2">
            <Link to="/" className="hover:text-[#182230]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#182230] font-medium">{copy.breadcrumbLabel}</span>
          </nav>
          <h1 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] text-[#182230] font-medium">
            {copy.heading}
          </h1>
          <p className="mt-2 text-[#4B5868]">
            {copy.subtitle}
          </p>
        </div>
      </section>

      <section className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 py-12">
        {quoteItems.length === 0 ? (
          <div className="max-w-[540px] mx-auto text-center py-14 px-6 bg-[#FFFFFF] border border-[#DCE3EC] rounded-[10px]">
            <h2 className="font-display text-2xl text-[#182230]">{copy.emptyHeading}</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#4B5868]">
              {copy.emptyBody}
            </p>
            <Link to="/products" className="btn-primary mt-7">
              {copy.exploreProductsLabel}
            </Link>
          </div>
        ) : (
          <div className="space-y-8">
            <div className="overflow-x-auto bg-[#FFFFFF] border border-[#DCE3EC] rounded-[10px]">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-[#F2F5F8] border-b border-[#DCE3EC] text-xs uppercase tracking-wider text-[#4B5868]">
                    <th className="py-3.5 px-5 font-semibold">Product</th>
                    <th className="py-3.5 px-5 font-semibold">Model / SKU</th>
                    <th className="py-3.5 px-5 font-semibold">Quantity</th>
                    <th className="py-3.5 px-5 font-semibold text-right">Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {quoteItems.map((item) => (
                    <tr key={item.key} className="border-b border-[#E8EDF3] last:border-b-0">
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-4">
                          <Link
                            to={`/products/${item.productSlug}`}
                            className="w-16 h-14 rounded-lg overflow-hidden bg-[#E8EDF3] border border-[#DCE3EC] shrink-0"
                          >
                            <SafeImage
                              src={item.imageUrl}
                              alt={item.productName}
                              className="w-full h-full object-cover"
                            />
                          </Link>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A6017]">
                              {item.categoryName}
                            </p>
                            <Link
                              to={`/products/${item.productSlug}`}
                              className="text-sm font-semibold text-[#182230] hover:text-[#C93E3C]"
                            >
                              {item.productName}
                            </Link>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-5 text-sm text-[#4B5868]">
                        {item.modelLabel || item.modelNumber || item.sku || 'Standard family'}
                      </td>
                      <td className="py-4 px-5">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateQuoteQuantity(item.key, Math.max(1, item.quantity - 1))}
                            disabled={item.quantity <= 1}
                            aria-label="Decrease quantity"
                            className="w-9 h-9 rounded-md border border-[#DCE3EC] bg-[#FAFBFC] inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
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
                              if (Number.isInteger(next) && next >= 1) updateQuoteQuantity(item.key, next);
                            }}
                            className="w-16 h-9 text-center text-sm font-semibold tabular-nums border border-[#DCE3EC] rounded-md bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => updateQuoteQuantity(item.key, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="w-9 h-9 rounded-md border border-[#DCE3EC] bg-[#FAFBFC] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-4 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => removeFromQuote(item.key)}
                          aria-label={`Remove ${item.productName}`}
                          className="w-9 h-9 rounded-md inline-flex items-center justify-center text-[#657283] hover:text-[#C93E3C] hover:bg-[#EDF2F8] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <Link to="/products" className="btn-secondary">
                  Continue Browsing
                </Link>
                {confirmClear ? (
                  <div className="flex items-center gap-3 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        clearQuote();
                        setConfirmClear(false);
                      }}
                      className="font-semibold text-[#B42318] hover:underline cursor-pointer"
                    >
                      Confirm clear list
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
                    className="text-sm font-medium text-[#4B5868] hover:text-[#182230] cursor-pointer"
                  >
                    Clear quote list
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-5">
                <p className="text-sm text-[#4B5868] tabular-nums">
                  Total units: <strong className="text-[#182230]">{quoteCount}</strong>
                </p>
                <Link to="/request-quote" className="btn-primary group">
                  <span>Request a Quote</span>
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
};
