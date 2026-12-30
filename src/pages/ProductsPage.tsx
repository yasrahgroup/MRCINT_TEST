import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Product } from '../../shared/types.ts';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';
import { SafeImage } from '../components/SafeImage.tsx';
import { apiRequest, isBackendUnavailable } from '../lib/api.ts';
import { getStaticProducts } from '../lib/staticPublicData.ts';
import { useApp } from '../lib/appContext.tsx';

type EnrichedProduct = Product & { categoryName: string; categorySlug: string };

const CATEGORY_ACCENT: Record<string, { bar: string; text: string }> = {
  'fans-and-motors': { bar: 'bg-[#1A4378]', text: 'text-[#1A4378]' },
  semiconductors: { bar: 'bg-[#C89028]', text: 'text-[#9A6D1B]' },
  'personal-safety-equipment': { bar: 'bg-[#C93E3C]', text: 'text-[#B2312F]' },
};

function getAccent(slug: string, idx: number) {
  if (CATEGORY_ACCENT[slug]) return CATEGORY_ACCENT[slug];
  const fallback = [
    { bar: 'bg-[#1A4378]', text: 'text-[#1A4378]' },
    { bar: 'bg-[#C89028]', text: 'text-[#9A6D1B]' },
    { bar: 'bg-[#C93E3C]', text: 'text-[#B2312F]' },
  ];
  return fallback[idx % fallback.length];
}

export const ProductsPage: React.FC = () => {
  const { categorySlug: routeCategory } = useParams<{ categorySlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { bootstrap, addToQuote } = useApp();
  const catCopy = resolveSiteUiCopy(bootstrap?.settings.uiCopy).catalogue;

  const urlQuery = searchParams.get('q') || '';
  const urlSort = searchParams.get('sort') || 'order';
  const activeCategory = routeCategory || searchParams.get('category') || 'all';

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [products, setProducts] = useState<EnrichedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(urlQuery);
    setDebouncedQuery(urlQuery);
  }, [urlQuery]);

  // Debounce search input & sync URL
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput);
      const next = new URLSearchParams(searchParams);
      if (searchInput.trim()) next.set('q', searchInput.trim());
      else next.delete('q');
      if (next.toString() !== searchParams.toString()) {
        setSearchParams(next, { replace: true });
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput, searchParams, setSearchParams]);

  const categories = bootstrap?.categories || [];
  const activeCatObj = useMemo(
    () => categories.find((c) => c.slug === activeCategory),
    [categories, activeCategory]
  );

  useEffect(() => {
    document.title =
      activeCatObj?.seoTitle || `${activeCatObj ? activeCatObj.name : 'Industrial & Technical Catalogue'} | MRC International FZE`;
  }, [activeCatObj]);

  useEffect(() => {
    let cancelled = false;
    const fetchProducts = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
        if (activeCategory && activeCategory !== 'all') params.set('category', activeCategory);
        if (urlSort) params.set('sort', urlSort);
        const res = await apiRequest<{ products: EnrichedProduct[]; total: number }>(
          `/api/public/products?${params.toString()}`
        );
        if (!cancelled) setProducts(res.products);
      } catch (err) {
        if (isBackendUnavailable(err)) {
          const fallback = getStaticProducts({
            q: debouncedQuery,
            category: activeCategory,
            sort: urlSort,
          });
          if (!cancelled) setProducts(fallback.products);
        } else if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load products.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchProducts();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, activeCategory, urlSort]);

  const displayedProducts = products;

  const handleCategoryToggle = (slug: string) => {
    setMobileFilterOpen(false);
    const qs = debouncedQuery.trim() ? `?q=${encodeURIComponent(debouncedQuery.trim())}` : '';
    if (slug === 'all' || slug === activeCategory) navigate(`/products${qs}`);
    else navigate(`/products/category/${slug}${qs}`);
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    navigate('/products');
  };

  const handleSortChange = (nextSort: string) => {
    const next = new URLSearchParams(searchParams);
    if (nextSort === 'order') next.delete('sort');
    else next.set('sort', nextSort);
    setSearchParams(next, { replace: true });
  };

  const handleAddToQuote = (product: EnrichedProduct) => {
    addToQuote({
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      categoryName: product.categoryName,
      imageUrl: product.imageUrl,
      quantity: 1,
    });
    setAddedFeedbackId(product.id);
    window.setTimeout(() => {
      setAddedFeedbackId((prev) => (prev === product.id ? null : prev));
    }, 1400);
  };

  const totalCatalogueCount = useMemo(
    () => categories.reduce((sum, c) => sum + c.productCount, 0),
    [categories]
  );

  const hasActiveFilter = activeCategory !== 'all' || Boolean(debouncedQuery.trim());

  return (
    <main className="pt-[58px] sm:pt-[72px] min-h-screen bg-transparent">
      {/* Compact Catalogue Top Header with Inline Right Search */}
      <section className="bg-[#FFFFFF] border-b border-[#E6EBF1] py-5 sm:py-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <nav
            aria-label="Breadcrumb"
            className="text-xs text-[#657283] mb-2.5 flex flex-wrap items-center gap-1.5"
          >
            <Link to="/" className="hover:text-[#1A4378]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              to="/products"
              className={activeCatObj ? 'hover:text-[#1A4378]' : 'text-[#182230] font-medium'}
            >
              {catCopy.breadcrumbLabel}
            </Link>
            {activeCatObj && (
              <>
                <span aria-hidden="true">/</span>
                <span className="text-[#182230] font-medium">{activeCatObj.name}</span>
              </>
            )}
          </nav>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-[clamp(1.85rem,3vw,2.5rem)] leading-[1.12] text-[#182230] font-medium">
                {activeCatObj ? activeCatObj.name : catCopy.title}
              </h1>
              <p className="mt-1.5 text-sm text-[#4B5868] max-w-xl">
                {activeCatObj ? activeCatObj.shortDescription : catCopy.subtitle}
              </p>
            </div>

            {/* Elevated Flex Search Bar (zero icon/placeholder overlap) */}
            <div className="w-full md:w-[320px] lg:w-[380px] shrink-0">
              <div className="group flex items-center gap-3 h-[46px] pl-2 pr-2 rounded-full bg-[#FAFBFC] border border-[#CFD8E3] shadow-[0_6px_18px_-12px_rgba(24,34,48,0.22)] transition-all duration-200 hover:border-[#9FB0C4] focus-within:bg-white focus-within:border-[#1A4378] focus-within:ring-4 focus-within:ring-[#1A4378]/10">
                <span className="w-8 h-8 rounded-full bg-[#EDF2F8] text-[#1A4378] flex items-center justify-center shrink-0 transition-colors group-focus-within:bg-[#1A4378] group-focus-within:text-white">
                  <Search className="w-4 h-4" strokeWidth={2} />
                </span>
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={catCopy.searchPlaceholder}
                  aria-label={catCopy.searchPlaceholder}
                  className="flex-1 min-w-0 bg-transparent text-[0.9rem] text-[#182230] placeholder:text-[#7B8797] focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    aria-label="Clear search"
                    className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#657283] hover:bg-[#EDF2F8] hover:text-[#1A4378] transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Sidebar + Catalogue Grid Layout */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-7 sm:py-8">
        <div className="flex flex-col lg:flex-row items-start gap-6 lg:gap-7">
          {/* Left Sticky Filter Sidebar */}
          <aside className="hidden lg:block w-[256px] shrink-0 sticky top-[88px]">
            <div className="bg-white border border-[#DCE3EC] rounded-[8px] p-5">
              <div className="flex items-center justify-between pb-3.5 border-b border-[#E6EBF1]">
                <h2 className="text-sm font-bold text-[#182230]">{catCopy.filterHeading}</h2>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="text-xs font-semibold text-[#C93E3C] hover:underline cursor-pointer"
                  >
                    {catCopy.clearAllLabel}
                  </button>
                )}
              </div>

              {/* Category Checkbox Group */}
              <div className="pt-4">
                <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[#657283] mb-3">
                  {catCopy.categoryHeading}
                </p>
                <div className="space-y-2.5">
                  <label className="flex items-center justify-between gap-2 text-[0.875rem] text-[#182230] cursor-pointer group">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={activeCategory === 'all'}
                        onChange={() => handleCategoryToggle('all')}
                        className="w-4 h-4 rounded border-[#B4C0CE] accent-[#1A4378] cursor-pointer"
                      />
                      <span className="truncate group-hover:text-[#1A4378]">{catCopy.allProductsLabel}</span>
                    </span>
                    <span className="text-xs text-[#657283] tabular-nums">{totalCatalogueCount}</span>
                  </label>
                  {categories.map((cat) => (
                    <label
                      key={cat.id}
                      className="flex items-center justify-between gap-2 text-[0.875rem] text-[#4B5868] cursor-pointer group"
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={activeCategory === cat.slug}
                          onChange={() => handleCategoryToggle(cat.slug)}
                          className="w-4 h-4 rounded border-[#B4C0CE] accent-[#1A4378] cursor-pointer"
                        />
                        <span
                          className={`truncate group-hover:text-[#1A4378] ${
                            activeCategory === cat.slug ? 'font-semibold text-[#182230]' : ''
                          }`}
                        >
                          {cat.name}
                        </span>
                      </span>
                      <span className="text-xs text-[#657283] tabular-nums">{cat.productCount}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* Right Main Catalogue Column */}
          <div className="flex-1 min-w-0 w-full">
            {/* Minimal Toolbar: Sort filter only (+ mobile filter trigger on small screens) */}
            <div className="flex items-center justify-between lg:justify-end gap-3 mb-5">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className="lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] bg-white border border-[#DCE3EC] text-xs font-semibold text-[#182230] hover:bg-[#F2F5F8]"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{catCopy.filterButtonLabel}</span>
              </button>

              <div className="flex items-center">
                <label className="sr-only" htmlFor="sort-products">
                  Sort products
                </label>
                <select
                  id="sort-products"
                  value={urlSort}
                  onChange={(e) => handleSortChange(e.target.value)}
                  className="mrc-input !w-auto !min-h-[40px] !py-1.5 !px-3.5 text-xs font-semibold text-[#182230] bg-white cursor-pointer"
                >
                  <option value="order">{catCopy.sortFeatured}</option>
                  <option value="name_asc">{catCopy.sortNameAsc}</option>
                  <option value="name_desc">{catCopy.sortNameDesc}</option>
                </select>
              </div>
            </div>

            {/* Error state */}
            {error && (
              <div className="mb-5 p-4 rounded-[8px] border border-[#C93E3C]/50 bg-[#FBF1F0] text-[#182230] text-sm">
                {error}
              </div>
            )}

            {/* Loading Skeleton */}
            {loading && (
              <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-5">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-[8px] border border-[#DCE3EC] bg-white overflow-hidden animate-pulse"
                  >
                    <div className="h-[3px] bg-[#DCE3EC]" />
                    <div className="p-3 pb-0">
                      <div className="aspect-[4/3] bg-[#F2F5F8] rounded-[5px]" />
                    </div>
                    <div className="p-4 space-y-2.5">
                      <div className="h-3 w-24 bg-[#E8EDF3] rounded" />
                      <div className="h-5 w-3/4 bg-[#E8EDF3] rounded" />
                      <div className="h-4 w-full bg-[#F2F5F8] rounded" />
                      <div className="flex gap-2 pt-3">
                        <div className="h-10 flex-1 bg-[#E8EDF3] rounded-[5px]" />
                        <div className="h-10 w-20 bg-[#F2F5F8] rounded-[5px]" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Empty State */}
            {!loading && !error && displayedProducts.length === 0 && (
              <div className="my-8 max-w-[540px] mx-auto text-center py-10 px-6 rounded-[8px] border border-[#DCE3EC] bg-white">
                <h2 className="font-display text-2xl text-[#182230]">
                  {catCopy.emptyHeading}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-[#4B5868]">
                  {debouncedQuery.trim()
                    ? `No catalogue items matched "${debouncedQuery.trim()}". Send your requirement directly to our team.`
                    : catCopy.emptyFallbackBody}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    to={`/lets-talk?type=PRODUCT&search=${encodeURIComponent(debouncedQuery.trim())}`}
                    className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm"
                  >
                    <span>{catCopy.enquireItemLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="btn-secondary !min-h-[42px] !py-2 !px-5 !text-sm"
                  >
                    {catCopy.clearFiltersLabel}
                  </button>
                </div>
              </div>
            )}

            {/* 3-Column Crisp Accent-Topped Product Card Grid */}
            {!loading && !error && displayedProducts.length > 0 && (
              <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-5">
                {displayedProducts.map((product, idx) => {
                  const justAdded = addedFeedbackId === product.id;
                  const accent = getAccent(product.categorySlug, idx);
                  const codeLabel = product.acronyms?.[0] || '';
                  return (
                    <motion.article
                      key={product.id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.35, delay: Math.min(idx * 0.035, 0.25) }}
                      className="group flex flex-col bg-white border border-[#DCE3EC] rounded-[8px] overflow-hidden transition-all duration-200 hover:border-[#B8C4D2] hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgba(24,34,48,0.18)]"
                    >
                      {/* Delicate 3px Logo-Harmonized Top Accent Stripe */}
                      <div className={`h-[3px] w-full ${accent.bar}`} aria-hidden="true" />

                      {/* Clean Framed Image Box */}
                      <Link to={`/products/${product.slug}`} className="block p-2 sm:p-3 pb-0">
                        <div className="aspect-[4/3] w-full overflow-hidden rounded-[5px] bg-[#F2F5F8] border border-[#EDF1F5]">
                          <SafeImage
                            src={product.imageUrl}
                            alt={product.name}
                            fallbackTitle={product.name}
                            className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                              product.imageFocalPosition || 'object-center'
                            }`}
                          />
                        </div>
                      </Link>

                      <div className="p-2.5 sm:p-4 pt-2.5 sm:pt-3.5 flex flex-col flex-1">
                        {/* Clean Unboxed Category + Acronym Code Row */}
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2 text-[9.5px] sm:text-[11px]">
                          <span className={`font-semibold tracking-[0.06em] uppercase truncate ${accent.text}`}>
                            {product.categoryName}
                          </span>
                          {codeLabel && (
                            <span className="hidden sm:inline font-mono text-[#657283] shrink-0">
                              {codeLabel}
                            </span>
                          )}
                        </div>

                        <h2 className="mt-1 sm:mt-1.5 font-display text-[0.94rem] sm:text-[1.18rem] leading-snug text-[#182230] font-medium line-clamp-2">
                          <Link
                            to={`/products/${product.slug}`}
                            className="hover:text-[#1A4378] transition-colors"
                          >
                            {product.name}
                          </Link>
                        </h2>

                        <p className="mt-1 sm:mt-1.5 text-[0.74rem] sm:text-[0.83rem] leading-relaxed text-[#4B5868] flex-1 line-clamp-2">
                          {product.shortDescription}
                        </p>

                        {/* Action Row: stacked cleanly on mobile 2-col, side-by-side on sm+ */}
                        <div className="mt-2.5 sm:mt-4 pt-2.5 sm:pt-3 border-t border-[#EDF1F5] flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2">
                          <button
                            type="button"
                            onClick={() => handleAddToQuote(product)}
                            className={`flex-1 min-h-[32px] sm:min-h-[38px] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-[4px] text-[0.72rem] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                              justAdded
                                ? 'bg-[#1A4378] text-white'
                                : 'bg-[#1A4378] text-white hover:bg-[#143560]'
                            }`}
                          >
                            {justAdded ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>{catCopy.addedLabel}</span>
                              </>
                            ) : (
                              <span>{catCopy.addToQuoteLabel}</span>
                            )}
                          </button>
                          <Link
                            to={`/products/${product.slug}`}
                            className="min-h-[30px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-[4px] border border-[#DCE3EC] text-[0.72rem] sm:text-xs font-semibold text-[#182230] hover:border-[#1A4378] hover:text-[#1A4378] inline-flex items-center justify-center transition-colors whitespace-nowrap"
                          >
                            {catCopy.detailsLabel}
                          </Link>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex items-end" role="dialog" aria-modal="true">
          <div
            onClick={() => setMobileFilterOpen(false)}
            className="absolute inset-0 bg-[#182230]/40 backdrop-blur-[2px]"
          />
          <div className="relative w-full bg-white rounded-t-xl border-t-2 border-[#1A4378] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl text-[#182230]">{catCopy.filterHeading}</h2>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="Close filters"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-[#F2F5F8]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5">
              <label className="flex items-center justify-between py-1 text-sm font-medium text-[#182230]">
                <span className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={activeCategory === 'all'}
                    onChange={() => handleCategoryToggle('all')}
                    className="w-4 h-4 accent-[#1A4378]"
                  />
                  {catCopy.allProductsLabel}
                </span>
                <span className="text-xs text-[#657283] tabular-nums">{totalCatalogueCount}</span>
              </label>
              {categories.map((cat) => (
                <label
                  key={cat.id}
                  className="flex items-center justify-between py-1 text-sm text-[#4B5868]"
                >
                  <span className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={activeCategory === cat.slug}
                      onChange={() => handleCategoryToggle(cat.slug)}
                      className="w-4 h-4 accent-[#1A4378]"
                    />
                    {cat.name}
                  </span>
                  <span className="text-xs text-[#657283] tabular-nums">{cat.productCount}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
