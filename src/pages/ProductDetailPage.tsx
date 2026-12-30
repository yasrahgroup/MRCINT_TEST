import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Maximize2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import type { Product } from '../../shared/types.ts';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';
import { SafeImage } from '../components/SafeImage.tsx';
import { apiRequest, isBackendUnavailable, safeExternalHref } from '../lib/api.ts';
import { getStaticProductBySlug } from '../lib/staticPublicData.ts';
import { useApp } from '../lib/appContext.tsx';

type EnrichedProduct = Product & { categoryName: string; categorySlug: string };

export const ProductDetailPage: React.FC = () => {
  const { productSlug } = useParams<{ productSlug: string }>();
  const { bootstrap, addToQuote, setDrawerOpen } = useApp();
  const pdCopy = resolveSiteUiCopy(bootstrap?.settings.uiCopy).productDetail;

  const [product, setProduct] = useState<EnrichedProduct | null>(null);
  const [related, setRelated] = useState<EnrichedProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeImage, setActiveImage] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!productSlug) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<{ product: EnrichedProduct; relatedProducts: EnrichedProduct[] }>(
          `/api/public/products/${encodeURIComponent(productSlug)}`
        );
        if (!cancelled) {
          setProduct(res.product);
          setRelated(res.relatedProducts);
          setActiveImage(0);
          setQuantity(1);
          setSelectedVariantId(res.product.variants[0]?.id || '');
          document.title = res.product.seoTitle || `${res.product.name} | MRC International`;
        }
      } catch (err) {
        if (isBackendUnavailable(err)) {
          const fallback = getStaticProductBySlug(productSlug);
          if (!cancelled) {
            if (fallback) {
              setProduct(fallback.product);
              setRelated(fallback.relatedProducts);
              setActiveImage(0);
              setQuantity(1);
              setSelectedVariantId(fallback.product.variants[0]?.id || '');
              document.title = fallback.product.seoTitle || `${fallback.product.name} | MRC International`;
            } else {
              setError('Product not found.');
            }
          }
        } else if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Product not found.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [productSlug]);

  if (loading) {
    return (
      <main className="pt-[110px] pb-20 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 animate-pulse">
          <div className="lg:col-span-6 aspect-[4/3] bg-[#E8EDF3] rounded-[10px]" />
          <div className="lg:col-span-6 space-y-4">
            <div className="h-4 w-32 bg-[#E8EDF3] rounded" />
            <div className="h-12 w-3/4 bg-[#E8EDF3] rounded" />
            <div className="h-24 w-full bg-[#F2F5F8] rounded" />
            <div className="h-12 w-48 bg-[#E8EDF3] rounded-lg" />
          </div>
        </div>
      </main>
    );
  }

  if (error || !product) {
    return (
      <main className="pt-[120px] pb-24 max-w-[680px] mx-auto px-4 text-center">
        <h1 className="font-display text-4xl text-[#182230]">Product Not Found</h1>
        <p className="mt-3 text-[#4B5868]">
          {error || 'The requested product could not be located in our catalogue.'}
        </p>
        <Link to="/products" className="btn-primary mt-8">
          Browse All Products
        </Link>
      </main>
    );
  }

  const galleryImages = product.gallery.length > 0 ? product.gallery : [product.imageUrl];
  const currentImg = galleryImages[activeImage] || product.imageUrl;
  const activeVariant = product.variants.find((v) => v.id === selectedVariantId);
  const firstDatasheet = product.documents[0];

  const handleAdd = () => {
    addToQuote({
      productId: product.id,
      productSlug: product.slug,
      productName: product.name,
      categoryName: product.categoryName,
      imageUrl: product.imageUrl,
      variantId: activeVariant?.id,
      modelLabel: activeVariant?.label,
      modelNumber: activeVariant?.modelNumber || product.modelNumber,
      sku: activeVariant?.sku || product.sku,
      quantity,
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1800);
  };

  const sortedSpecs = [...product.specifications].sort((a, b) => a.displayOrder - b.displayOrder);

  return (
    <main className="pt-[72px] bg-transparent min-h-screen">
      {/* Breadcrumb bar */}
      <div className="border-b border-[#DCE3EC] bg-[#F2F5F8]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-4">
          <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-[#4B5868] flex flex-wrap items-center gap-2">
            <Link to="/" className="hover:text-[#182230]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link to="/products" className="hover:text-[#182230]">
              Products
            </Link>
            <span aria-hidden="true">/</span>
            <Link to={`/products/category/${product.categorySlug}`} className="hover:text-[#182230]">
              {product.categoryName}
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#182230] font-medium">{product.name}</span>
          </nav>
        </div>
      </div>

      {/* Main Split View */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left: Gallery */}
          <div className="lg:col-span-6 space-y-4">
            <div className="relative group aspect-[4/3] w-full rounded-[10px] overflow-hidden border border-[#C89028]/45 bg-[#E8EDF3]">
              <SafeImage
                src={currentImg}
                alt={product.name}
                priority
                fallbackTitle={product.name}
                className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                  activeImage === 0 ? product.imageFocalPosition || 'object-center' : 'object-center'
                }`}
              />
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Open full-screen image viewer"
                className="absolute bottom-4 right-4 w-10 h-10 rounded-lg bg-[#FFFFFF]/90 border border-[#C89028]/60 text-[#182230] inline-flex items-center justify-center hover:bg-[#EDF2F8] transition-colors cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>

            {galleryImages.length > 1 && (
              <div className="flex flex-wrap gap-3">
                {galleryImages.map((img, i) => (
                  <button
                    key={`${img}-${i}`}
                    type="button"
                    onClick={() => setActiveImage(i)}
                    aria-label={`View image ${i + 1}`}
                    className={`w-20 h-16 rounded-lg overflow-hidden border transition-all cursor-pointer ${
                      i === activeImage
                        ? 'border-[#182230] ring-2 ring-[#1A4378]'
                        : 'border-[#DCE3EC] hover:border-[#C89028]'
                    }`}
                  >
                    <SafeImage src={img} alt={`${product.name} view ${i + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Summary & Actions */}
          <div className="lg:col-span-6 space-y-6">
            <div>
              <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#8A6017]">
                {product.categoryName}
              </p>
              <h1 className="mt-2 font-display text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.12] text-[#182230] font-medium">
                {product.name}
              </h1>
              <p className="mt-4 text-[1.05rem] leading-relaxed text-[#4B5868]">
                {product.shortDescription}
              </p>
            </div>

            {/* Optional Metadata (hidden when unavailable) */}
            {(product.manufacturer || product.modelNumber || product.sku) && (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-y border-[#DCE3EC]">
                {product.manufacturer && (
                  <div>
                    <dt className="text-xs font-medium text-[#657283]">{pdCopy.manufacturerLabel}</dt>
                    <dd className="text-sm font-semibold text-[#182230] mt-0.5">{product.manufacturer}</dd>
                  </div>
                )}
                {(activeVariant?.modelNumber || product.modelNumber) && (
                  <div>
                    <dt className="text-xs font-medium text-[#657283]">{pdCopy.modelNumberLabel}</dt>
                    <dd className="text-sm font-semibold text-[#182230] mt-0.5 tabular-nums">
                      {activeVariant?.modelNumber || product.modelNumber}
                    </dd>
                  </div>
                )}
                {(activeVariant?.sku || product.sku) && (
                  <div>
                    <dt className="text-xs font-medium text-[#657283]">{pdCopy.skuLabel}</dt>
                    <dd className="text-sm font-semibold text-[#182230] mt-0.5 tabular-nums">
                      {activeVariant?.sku || product.sku}
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {/* Variant selector when models exist */}
            {product.variants.length > 0 && (
              <div>
                <label htmlFor="variant-select" className="block text-sm font-semibold text-[#182230] mb-2">
                  {pdCopy.selectVariantLabel}
                </label>
                <select
                  id="variant-select"
                  value={selectedVariantId}
                  onChange={(e) => setSelectedVariantId(e.target.value)}
                  className="mrc-input max-w-md"
                >
                  {product.variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} {v.modelNumber ? `(${v.modelNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Quantity & Actions */}
            <div className="pt-2 space-y-4">
              <div>
                <label htmlFor="product-qty" className="block text-sm font-semibold text-[#182230] mb-2">
                  {pdCopy.quantityLabel}
                </label>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    aria-label="Decrease quantity"
                    className="w-11 h-11 rounded-lg border border-[#DCE3EC] bg-[#FFFFFF] inline-flex items-center justify-center text-[#182230] disabled:opacity-40 hover:bg-[#E8EDF3]/60 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    id="product-qty"
                    type="number"
                    min={1}
                    step={1}
                    value={quantity}
                    onChange={(e) => {
                      const next = Number.parseInt(e.target.value, 10);
                      if (Number.isInteger(next) && next >= 1) setQuantity(next);
                    }}
                    className="w-20 h-11 text-center text-base font-semibold tabular-nums border border-[#DCE3EC] bg-[#FFFFFF] rounded-lg text-[#182230]"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => q + 1)}
                    aria-label="Increase quantity"
                    className="w-11 h-11 rounded-lg border border-[#DCE3EC] bg-[#FFFFFF] inline-flex items-center justify-center text-[#182230] hover:bg-[#E8EDF3]/60 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button type="button" onClick={handleAdd} className="btn-primary min-w-[200px]">
                  {justAdded ? (
                    <>
                      <Check className="w-4.5 h-4.5" />
                      <span>{pdCopy.addedToQuoteLabel}</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4.5 h-4.5" />
                      <span>{pdCopy.addToQuoteLabel}</span>
                    </>
                  )}
                </button>

                <Link
                  to={`/lets-talk?type=PRODUCT&product=${encodeURIComponent(product.id)}`}
                  className="btn-secondary"
                >
                  {pdCopy.enquireProductLabel}
                </Link>

                {firstDatasheet && (
                  <a
                    href={safeExternalHref(firstDatasheet.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary"
                  >
                    <Download className="w-4 h-4" />
                    <span>{pdCopy.downloadDatasheetLabel}</span>
                  </a>
                )}
              </div>

              {justAdded && (
                <p className="text-sm text-[#4B5868]">
                  Item added.{' '}
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="font-semibold underline decoration-[#1A4378] underline-offset-4 hover:text-[#C93E3C] cursor-pointer"
                  >
                    {pdCopy.openQuoteListLabel}
                  </button>
                </p>
              )}

              <p className="text-xs text-[#657283] pt-1">
                {pdCopy.quotationNotice}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Lower Details */}
      <section className="border-t border-[#DCE3EC] bg-[#FFFFFF] py-16">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-14">
          {/* Overview Description */}
          {product.description && (
            <div className="max-w-[780px]">
              <h2 className="font-display text-3xl text-[#182230] font-medium">{pdCopy.overviewHeading}</h2>
              <div className="w-12 h-px bg-[#C89028] my-4" aria-hidden="true" />
              <p className="text-[1rem] leading-[1.75] text-[#4B5868] whitespace-pre-line">
                {product.description}
              </p>
            </div>
          )}

          {/* Technical Specifications (hidden if empty) */}
          {sortedSpecs.length > 0 && (
            <div>
              <h2 className="font-display text-3xl text-[#182230] font-medium">{pdCopy.specificationsHeading}</h2>
              <div className="mt-6 overflow-x-auto border border-[#DCE3EC] rounded-[10px] bg-[#FFFFFF]">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F2F5F8] border-b border-[#DCE3EC] text-xs uppercase tracking-wider text-[#4B5868]">
                      <th className="py-3.5 px-5 font-semibold">Parameter</th>
                      <th className="py-3.5 px-5 font-semibold">Value</th>
                      <th className="py-3.5 px-5 font-semibold">Unit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedSpecs.map((spec) => (
                      <tr key={spec.id} className="border-b border-[#E8EDF3] last:border-b-0 text-sm">
                        <td className="py-3.5 px-5 font-medium text-[#182230]">{spec.name}</td>
                        <td className="py-3.5 px-5 text-[#4B5868] tabular-nums">{spec.value}</td>
                        <td className="py-3.5 px-5 text-[#4B5868]">{spec.unit || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Applications */}
          {product.applications.length > 0 && (
            <div>
              <h2 className="font-display text-3xl text-[#182230] font-medium">{pdCopy.applicationsHeading}</h2>
              <ul className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {product.applications.map((app) => (
                  <li
                    key={app}
                    className="py-3.5 px-4 border border-[#DCE3EC] rounded-lg bg-[#FAFBFC] text-sm font-medium text-[#182230]"
                  >
                    {app}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Technical Documents (hidden if empty) */}
          {product.documents.length > 0 && (
            <div>
              <h2 className="font-display text-3xl text-[#182230] font-medium">{pdCopy.documentsHeading}</h2>
              <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                {product.documents.map((doc) => (
                  <a
                    key={doc.id}
                    href={safeExternalHref(doc.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-4 border border-[#DCE3EC] rounded-lg bg-[#FAFBFC] flex items-center justify-between gap-4 hover:border-[#C89028] transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#182230]">{doc.title}</p>
                      <p className="text-xs text-[#4B5868] mt-0.5">
                        {doc.fileType}
                        {doc.fileSizeLabel ? ` · ${doc.fileSizeLabel}` : ''}
                      </p>
                    </div>
                    <Download className="w-4.5 h-4.5 text-[#8A6017] shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="border-t border-[#DCE3EC] bg-[#F2F5F8] py-16">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="flex items-end justify-between gap-4 mb-8">
              <h2 className="font-display text-3xl text-[#182230] font-medium">{pdCopy.relatedHeading}</h2>
              <Link
                to={`/products/category/${product.categorySlug}`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#182230] hover:text-[#C93E3C]"
              >
                <span>{pdCopy.viewCategoryLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {related.map((rp) => (
                <Link
                  key={rp.id}
                  to={`/products/${rp.slug}`}
                  className="group bg-[#FFFFFF] border border-[#DCE3EC] rounded-[10px] overflow-hidden hover:border-[#C89028] transition-all"
                >
                  <div className="aspect-[4/3] bg-[#E8EDF3] overflow-hidden">
                    <SafeImage
                      src={rp.imageUrl}
                      alt={rp.name}
                      fallbackTitle={rp.name}
                      className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                        rp.imageFocalPosition || 'object-center'
                      }`}
                    />
                  </div>
                  <div className="p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A6017]">
                      {rp.categoryName}
                    </p>
                    <h3 className="mt-1 font-display text-lg text-[#182230] group-hover:text-[#C93E3C] transition-colors">
                      {rp.name}
                    </h3>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#182230]/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close image viewer"
            className="absolute top-5 right-5 w-11 h-11 rounded-lg bg-[#FAFBFC] text-[#182230] inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={currentImg}
            alt={product.name}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[86vh] max-w-[92vw] object-contain rounded-lg"
          />
        </div>
      )}
    </main>
  );
};
