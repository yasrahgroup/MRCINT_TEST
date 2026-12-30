import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ExternalLink, Loader2, Mail, MapPin, Phone } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { EnquiryType, Product } from '../../shared/types.ts';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';
import { AttachmentUploader, type PendingAttachment } from '../components/AttachmentUploader.tsx';
import { apiRequest, isBackendUnavailable, safeExternalHref } from '../lib/api.ts';
import { getStaticProducts } from '../lib/staticPublicData.ts';
import { useApp } from '../lib/appContext.tsx';

type EnquiryFieldErrors = Partial<
  Record<'fullName' | 'email' | 'phone' | 'serviceId' | 'message', string>
>;

export const LetsTalkPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { bootstrap, quoteItems } = useApp();

  const settings = bootstrap?.settings;
  const formsCopy = resolveSiteUiCopy(settings?.uiCopy).forms;
  const categories = bootstrap?.categories || [];
  const services = bootstrap?.services || [];
  const page = bootstrap?.pages['lets-talk'];
  const hero = page?.sections.find((s) => s.key === 'hero');

  const initialTypeParam = (searchParams.get('type') || 'GENERAL').toUpperCase();
  const initialType: EnquiryType = ['GENERAL', 'PRODUCT', 'SERVICE', 'QUOTATION'].includes(initialTypeParam)
    ? (initialTypeParam as EnquiryType)
    : 'GENERAL';
  const initialProduct = searchParams.get('product') || '';
  const initialService = searchParams.get('service') || '';
  const initialSearch = searchParams.get('search') || '';

  const [allProducts, setAllProducts] = useState<Array<Product & { categoryName: string }>>([]);
  const [enquiryType, setEnquiryType] = useState<EnquiryType>(initialType);
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState(formsCopy.defaultCountry);
  const [categoryId, setCategoryId] = useState('');
  const [productId, setProductId] = useState(initialProduct);
  const [serviceId, setServiceId] = useState(initialService);
  const [message, setMessage] = useState(
    initialSearch ? `I am enquiring about: ${initialSearch}\n` : ''
  );
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<EnquiryFieldErrors>({});
  const errorRef = useRef<HTMLDivElement | null>(null);
  const idempotencyKeyRef = useRef<string>(`enq-${crypto.randomUUID()}`);
  const formStartedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    document.title = page?.seoTitle || "Let's Talk | MRC International";
  }, [page?.seoTitle]);

  useEffect(() => {
    const nextTypeParam = (searchParams.get('type') || 'GENERAL').toUpperCase();
    const nextType: EnquiryType = ['GENERAL', 'PRODUCT', 'SERVICE', 'QUOTATION'].includes(nextTypeParam)
      ? (nextTypeParam as EnquiryType)
      : 'GENERAL';
    setEnquiryType(nextType);
    if (initialSearch) {
      setMessage((prev) => (prev.trim() ? prev : `I am enquiring about: ${initialSearch}\n`));
    }
  }, [searchParams, initialSearch]);

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      errorRef.current.focus();
    }
  }, [error]);

  useEffect(() => {
    void apiRequest<{ products: Array<Product & { categoryName: string }> }>('/api/public/products')
      .then((res) => {
        setAllProducts(res.products);
        if (initialProduct) {
          const found = res.products.find((p) => p.id === initialProduct || p.slug === initialProduct);
          if (found) {
            setProductId(found.id);
            setCategoryId(found.categoryId);
          }
        } else {
          setProductId('');
        }
      })
      .catch((err) => {
        if (!isBackendUnavailable(err)) return;
        const fallback = getStaticProducts();
        setAllProducts(fallback.products);
        if (initialProduct) {
          const found = fallback.products.find((p) => p.id === initialProduct || p.slug === initialProduct);
          if (found) {
            setProductId(found.id);
            setCategoryId(found.categoryId);
          }
        } else {
          setProductId('');
        }
      });
  }, [initialProduct]);

  useEffect(() => {
    if (initialService) {
      const found = services.find((s) => s.id === initialService || s.slug === initialService);
      if (found) setServiceId(found.id);
    }
  }, [initialService, services]);

  const filteredProducts = useMemo(() => {
    if (!categoryId) return allProducts;
    return allProducts.filter((p) => p.categoryId === categoryId);
  }, [allProducts, categoryId]);

  const clearFieldError = (field: keyof EnquiryFieldErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (error) setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (enquiryType === 'QUOTATION') {
      navigate('/request-quote');
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const trimmedMessage = message.trim();

    const nextFieldErrors: EnquiryFieldErrors = {};

    if (trimmedName.length < 2) {
      nextFieldErrors.fullName = 'Please enter your full name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextFieldErrors.email = 'Please enter a valid email address.';
    }
    if (trimmedPhone && !/^[0-9+\-()\s.]{5,40}$/.test(trimmedPhone)) {
      nextFieldErrors.phone = 'Please enter a valid phone number.';
    }
    if (enquiryType === 'SERVICE' && !serviceId) {
      nextFieldErrors.serviceId = 'Please select a service.';
    }
    if ((enquiryType === 'GENERAL' || enquiryType === 'SERVICE') && trimmedMessage.length < 5) {
      nextFieldErrors.message = 'Please enter a brief message describing your requirements (at least 5 characters).';
    }
    if (enquiryType === 'PRODUCT' && !productId && trimmedMessage.length < 5) {
      nextFieldErrors.message = 'Please select a product or briefly describe the item you need.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError(Object.values(nextFieldErrors)[0] || 'Please review the highlighted fields.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        referenceNumber: string;
        emailStatus: string;
        ackEmailStatus?: string;
        duplicate?: boolean;
      }>('/api/public/enquiries', {
        method: 'POST',
        body: {
          fullName: trimmedName,
          companyName: companyName.trim(),
          email: trimmedEmail,
          phone: trimmedPhone,
          country: country.trim(),
          enquiryType,
          categoryId,
          productId: enquiryType === 'PRODUCT' ? productId : '',
          serviceId: enquiryType === 'SERVICE' ? serviceId : '',
          searchTerm: initialSearch,
          message: trimmedMessage,
          website: honeypot,
          formElapsedMs: Math.max(0, Date.now() - formStartedAtRef.current),
          attachments: attachments.map((a) => ({
            fileName: a.fileName,
            mimeType: a.mimeType,
            dataBase64: a.dataBase64,
          })),
          idempotencyKey: idempotencyKeyRef.current,
        },
      });
      idempotencyKeyRef.current = `enq-${crypto.randomUUID()}`;
      formStartedAtRef.current = Date.now();
      setAttachments([]);
      const params = new URLSearchParams({
        type: 'enquiry',
        ref: res.referenceNumber,
        emailStatus: res.emailStatus,
      });
      if (res.ackEmailStatus) {
        params.set('ackEmailStatus', res.ackEmailStatus);
      }
      if (res.duplicate) {
        params.set('duplicate', '1');
      }
      navigate(`/confirmation?${params.toString()}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to submit enquiry. Your details have been preserved.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const messageRequired =
    enquiryType === 'GENERAL' || enquiryType === 'SERVICE' || (enquiryType === 'PRODUCT' && !productId);

  return (
    <main className="pt-[72px] min-h-screen bg-transparent">
      <section className="bg-[#F2F5F8] border-b border-[#DCE3EC] blueprint-subtle py-8 sm:py-10">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10">
          <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-[#4B5868] mb-4 flex items-center gap-2">
            <Link to="/" className="hover:text-[#182230]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#182230] font-medium">Let&apos;s Talk</span>
          </nav>

          <h1 className="font-display text-[clamp(2.2rem,4.4vw,3.6rem)] leading-[1.08] text-[#182230] font-medium">
            {hero?.title || "Let's Talk."}
          </h1>
          <p className="mt-3 text-[1.0625rem] leading-relaxed text-[#4B5868] max-w-xl">
            {hero?.body || 'Tell us what you need, and our team will help you explore the available options.'}
          </p>
        </div>
      </section>

      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-10 py-12 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left: Official Company Details */}
          <aside className="lg:col-span-5 space-y-8">
            <div>
              <h2 className="font-display text-3xl text-[#182230] font-medium">
                {settings?.companyName || 'MRC International'}
              </h2>
              <div className="w-12 h-px bg-[#C89028] my-4" aria-hidden="true" />
              <p className="text-[0.95rem] leading-relaxed text-[#4B5868]">
                {settings?.companyIntro ||
                  'Based in Ajman, United Arab Emirates, supplying industrial fans and motors, semiconductors, and personal safety equipment.'}
              </p>
            </div>

            <div className="space-y-5 border-t border-[#DCE3EC] pt-7">
              <div className="flex items-start gap-3.5">
                <MapPin className="w-5 h-5 text-[#8A6017] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#8A6017]">{formsCopy.officeAddressLabel}</p>
                  <p className="text-[0.95rem] text-[#182230] mt-1 leading-relaxed">
                    {settings?.address || 'Suite 208, Ajman Freezone, Ajman – UAE'}
                  </p>
                  {settings?.directionsUrl && (
                    <a
                      href={safeExternalHref(settings.directionsUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 mt-2 text-sm font-semibold text-[#182230] underline decoration-[#1A4378] underline-offset-4 hover:text-[#C93E3C]"
                    >
                      <span>{formsCopy.openDirectionsLabel}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Mail className="w-5 h-5 text-[#8A6017] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#8A6017]">{formsCopy.emailLabel}</p>
                  <a
                    href={`mailto:${settings?.email || 'info@mrcint.com'}`}
                    className="block text-[0.95rem] text-[#182230] mt-1 hover:text-[#C93E3C] underline decoration-transparent hover:decoration-[#1A4378] underline-offset-4"
                  >
                    {settings?.email || 'info@mrcint.com'}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Phone className="w-5 h-5 text-[#8A6017] mt-0.5 shrink-0" />
                <div className="space-y-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#8A6017]">{formsCopy.mobileLabel}</p>
                    <a
                      href={safeExternalHref(settings?.mobileHref || 'tel:+971505508798')}
                      className="block text-[0.95rem] text-[#182230] mt-0.5 tabular-nums hover:text-[#C93E3C]"
                    >
                      {settings?.mobile || '+971 50 550 8798'}
                    </a>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#8A6017]">{formsCopy.landlineLabel}</p>
                    <a
                      href={safeExternalHref(settings?.landlineHref || 'tel:+97142546217')}
                      className="block text-[0.95rem] text-[#182230] mt-0.5 tabular-nums hover:text-[#C93E3C]"
                    >
                      {settings?.landline || '+971 (04) 254 6217'}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </aside>

          {/* Right: Dynamic Enquiry Form */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="lg:col-span-7 bg-[#FFFFFF] border border-[#DCE3EC] rounded-[10px] p-6 sm:p-8 space-y-5 relative"
          >
            <h2 className="font-display text-2xl text-[#182230]">{formsCopy.enquiryFormHeading}</h2>

            {/* Honeypot anti-spam trap (hidden from real users and assistive tech) */}
            <div className="absolute -left-[9999px] w-px h-px overflow-hidden" aria-hidden="true">
              <label htmlFor="enq-website">Website</label>
              <input
                id="enq-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            {error && (
              <div
                ref={errorRef}
                role="alert"
                tabIndex={-1}
                className="p-4 rounded-lg bg-[#FBF1F0] border border-[#C93E3C] text-sm text-[#7D2321] focus:outline-none focus:ring-2 focus:ring-[#C93E3C]/30"
              >
                {error}
              </div>
            )}

            <div>
              <label htmlFor="enq-type" className="block text-sm font-semibold text-[#182230] mb-1.5">
                {formsCopy.enquiryTypeLabel}
              </label>
              <select
                id="enq-type"
                value={enquiryType}
                onChange={(e) => {
                  setEnquiryType(e.target.value as EnquiryType);
                  setFieldErrors({});
                  if (error) setError(null);
                }}
                className="mrc-input"
              >
                <option value="GENERAL">{formsCopy.typeGeneralLabel}</option>
                <option value="PRODUCT">{formsCopy.typeProductLabel}</option>
                <option value="SERVICE">{formsCopy.typeServiceLabel}</option>
                <option value="QUOTATION">{formsCopy.typeQuotationLabel}</option>
              </select>
            </div>

            {enquiryType === 'QUOTATION' ? (
              <div className="p-5 rounded-lg bg-[#F2F5F8] border border-[#C89028]/50 space-y-4">
                <p className="text-sm text-[#182230] leading-relaxed">
                  You currently have <strong className="tabular-nums">{quoteItems.length}</strong> product
                  {quoteItems.length === 1 ? '' : 's'} in your quote list. Multi-product quotation requests are submitted via our dedicated RFQ workflow.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Link
                    to={quoteItems.length > 0 ? '/request-quote' : '/products'}
                    className="btn-primary group"
                  >
                    <span>{quoteItems.length > 0 ? 'Continue to Request Quote' : 'Browse Products First'}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="enq-name" className="block text-sm font-semibold text-[#182230] mb-1.5">
                      Full Name <span className="text-[#C93E3C]">*</span>
                    </label>
                    <input
                      id="enq-name"
                      name="fullName"
                      autoComplete="name"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        clearFieldError('fullName');
                      }}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={fieldErrors.fullName ? 'enq-name-error' : undefined}
                      className={`mrc-input ${fieldErrors.fullName ? '!border-[#C93E3C]' : ''}`}
                      placeholder="Your full name"
                    />
                    {fieldErrors.fullName && (
                      <p id="enq-name-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="enq-company" className="block text-sm font-semibold text-[#182230] mb-1.5">
                      Company Name
                    </label>
                    <input
                      id="enq-company"
                      name="companyName"
                      autoComplete="organization"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="mrc-input"
                      placeholder="Company or organization"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label htmlFor="enq-email" className="block text-sm font-semibold text-[#182230] mb-1.5">
                      Email Address <span className="text-[#C93E3C]">*</span>
                    </label>
                    <input
                      id="enq-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clearFieldError('email');
                      }}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'enq-email-error' : undefined}
                      className={`mrc-input ${fieldErrors.email ? '!border-[#C93E3C]' : ''}`}
                      placeholder="name@company.com"
                    />
                    {fieldErrors.email && (
                      <p id="enq-email-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="enq-phone" className="block text-sm font-semibold text-[#182230] mb-1.5">
                      Phone Number
                    </label>
                    <input
                      id="enq-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        clearFieldError('phone');
                      }}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'enq-phone-error' : undefined}
                      className={`mrc-input ${fieldErrors.phone ? '!border-[#C93E3C]' : ''}`}
                      placeholder="+971 ..."
                    />
                    {fieldErrors.phone && (
                      <p id="enq-phone-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="enq-country" className="block text-sm font-semibold text-[#182230] mb-1.5">
                    Country
                  </label>
                  <input
                    id="enq-country"
                    name="country"
                    autoComplete="country-name"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="mrc-input"
                  />
                </div>

                {enquiryType === 'PRODUCT' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <label htmlFor="enq-category" className="block text-sm font-semibold text-[#182230] mb-1.5">
                        Product Category
                      </label>
                      <select
                        id="enq-category"
                        value={categoryId}
                        onChange={(e) => {
                          setCategoryId(e.target.value);
                          setProductId('');
                        }}
                        className="mrc-input"
                      >
                        <option value="">All Categories</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="enq-product" className="block text-sm font-semibold text-[#182230] mb-1.5">
                        Product
                      </label>
                      <select
                        id="enq-product"
                        value={productId}
                        onChange={(e) => {
                          setProductId(e.target.value);
                          clearFieldError('message');
                        }}
                        className="mrc-input"
                      >
                        <option value="">Select a product (optional)</option>
                        {filteredProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {enquiryType === 'SERVICE' && (
                  <div>
                    <label htmlFor="enq-service" className="block text-sm font-semibold text-[#182230] mb-1.5">
                      Selected Service <span className="text-[#C93E3C]">*</span>
                    </label>
                    <select
                      id="enq-service"
                      required
                      value={serviceId}
                      onChange={(e) => {
                        setServiceId(e.target.value);
                        clearFieldError('serviceId');
                      }}
                      aria-invalid={Boolean(fieldErrors.serviceId)}
                      aria-describedby={fieldErrors.serviceId ? 'enq-service-error' : undefined}
                      className={`mrc-input ${fieldErrors.serviceId ? '!border-[#C93E3C]' : ''}`}
                    >
                      <option value="">Select a service</option>
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.numberLabel}. {s.title}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.serviceId && (
                      <p id="enq-service-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                        {fieldErrors.serviceId}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label htmlFor="enq-message" className="block text-sm font-semibold text-[#182230] mb-1.5">
                    Message {messageRequired && <span className="text-[#C93E3C]">*</span>}
                  </label>
                  <textarea
                    id="enq-message"
                    rows={5}
                    required={messageRequired}
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      clearFieldError('message');
                    }}
                    aria-invalid={Boolean(fieldErrors.message)}
                    aria-describedby={fieldErrors.message ? 'enq-message-error' : undefined}
                    className={`mrc-input resize-y ${fieldErrors.message ? '!border-[#C93E3C]' : ''}`}
                    placeholder={formsCopy.enquiryMessagePlaceholder}
                  />
                  {fieldErrors.message && (
                    <p id="enq-message-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                      {fieldErrors.message}
                    </p>
                  )}
                </div>

                <AttachmentUploader
                  id="enq-attachments"
                  value={attachments}
                  onChange={setAttachments}
                  label={formsCopy.enquiryAttachmentLabel}
                />

                <div className="pt-2 space-y-2.5">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary w-full sm:w-auto min-w-[210px] group"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <span>{formsCopy.enquirySubmitLabel}</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      </section>
    </main>
  );
};
