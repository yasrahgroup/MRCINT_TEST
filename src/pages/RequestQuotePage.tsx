import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';
import { AttachmentUploader, type PendingAttachment } from '../components/AttachmentUploader.tsx';
import { apiRequest } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';

type RfqFieldErrors = Partial<
  Record<'fullName' | 'email' | 'phone' | 'privacyAccepted' | 'items', string>
>;

export const RequestQuotePage: React.FC = () => {
  const navigate = useNavigate();
  const { bootstrap, quoteItems, updateQuoteQuantity, removeFromQuote, clearQuote } = useApp();
  const formsCopy = resolveSiteUiCopy(bootstrap?.settings.uiCopy).forms;

  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState(formsCopy.defaultCountry);
  const [additionalRequirements, setAdditionalRequirements] = useState('');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<RfqFieldErrors>({});
  const errorRef = useRef<HTMLDivElement | null>(null);
  const idempotencyKeyRef = useRef<string>(`rfq-${crypto.randomUUID()}`);
  const formStartedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    document.title = 'Request a Quotation | MRC International';
  }, []);

  useEffect(() => {
    if (error && errorRef.current) {
      errorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      errorRef.current.focus();
    }
  }, [error]);

  const clearFieldError = (field: keyof RfqFieldErrors) => {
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

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const nextFieldErrors: RfqFieldErrors = {};

    if (quoteItems.length === 0) {
      nextFieldErrors.items = 'Please add at least one product before submitting your quotation request.';
    }
    if (trimmedName.length < 2) {
      nextFieldErrors.fullName = 'Please enter your full name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextFieldErrors.email = 'Please enter a valid email address.';
    }
    if (trimmedPhone && !/^[0-9+\-()\s.]{5,40}$/.test(trimmedPhone)) {
      nextFieldErrors.phone = 'Please enter a valid phone number.';
    }
    if (!privacyAccepted) {
      nextFieldErrors.privacyAccepted = 'Please acknowledge the privacy notice to submit your request.';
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
      }>('/api/public/rfq', {
        method: 'POST',
        body: {
          fullName: trimmedName,
          companyName: companyName.trim(),
          email: trimmedEmail,
          phone: trimmedPhone,
          country: country.trim(),
          additionalRequirements: additionalRequirements.trim(),
          idempotencyKey: idempotencyKeyRef.current,
          website: honeypot,
          formElapsedMs: Math.max(0, Date.now() - formStartedAtRef.current),
          attachments: attachments.map((a) => ({
            fileName: a.fileName,
            mimeType: a.mimeType,
            dataBase64: a.dataBase64,
          })),
          items: quoteItems.map((item) => ({
            productId: item.productId,
            variantId: item.variantId,
            quantity: item.quantity,
          })),
        },
      });
      idempotencyKeyRef.current = `rfq-${crypto.randomUUID()}`;
      formStartedAtRef.current = Date.now();
      setAttachments([]);
      clearQuote();
      const params = new URLSearchParams({
        type: 'rfq',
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
        err instanceof Error
          ? err.message
          : 'Your quotation could not be submitted. Your selected products have been preserved.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="pt-[72px] min-h-screen bg-transparent">
      <section className="bg-[#F2F5F8] border-b border-[#DCE3EC] py-8 sm:py-10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10">
          <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-[#4B5868] mb-4 flex items-center gap-2">
            <Link to="/" className="hover:text-[#182230]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <Link to="/quote-list" className="hover:text-[#182230]">
              Quote List
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#182230] font-medium">{formsCopy.rfqBreadcrumbLabel}</span>
          </nav>
          <h1 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] text-[#182230] font-medium">
            {formsCopy.rfqHeading}
          </h1>
          <p className="mt-2 text-[#4B5868] max-w-2xl">
            {formsCopy.rfqSubtitle}
          </p>
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left: Form */}
          <form
            onSubmit={handleSubmit}
            noValidate
            className="order-2 lg:order-1 lg:col-span-7 bg-[#FFFFFF] border border-[#DCE3EC] rounded-[10px] p-6 sm:p-8 space-y-5 relative"
          >
            <h2 className="font-display text-2xl text-[#182230]">{formsCopy.rfqContactHeading}</h2>

            {/* Honeypot anti-spam trap (hidden from real users and assistive tech) */}
            <div className="absolute -left-[9999px] w-px h-px overflow-hidden" aria-hidden="true">
              <label htmlFor="rfq-website">Website</label>
              <input
                id="rfq-website"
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor="rfq-name" className="block text-sm font-semibold text-[#182230] mb-1.5">
                  Full Name <span className="text-[#C93E3C]">*</span>
                </label>
                <input
                  id="rfq-name"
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
                  aria-describedby={fieldErrors.fullName ? 'rfq-name-error' : undefined}
                  className={`mrc-input ${fieldErrors.fullName ? '!border-[#C93E3C]' : ''}`}
                  placeholder="Your full name"
                />
                {fieldErrors.fullName && (
                  <p id="rfq-name-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="rfq-company" className="block text-sm font-semibold text-[#182230] mb-1.5">
                  Company Name
                </label>
                <input
                  id="rfq-company"
                  name="companyName"
                  autoComplete="organization"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="mrc-input"
                  placeholder="Organization or business name"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label htmlFor="rfq-email" className="block text-sm font-semibold text-[#182230] mb-1.5">
                  Email Address <span className="text-[#C93E3C]">*</span>
                </label>
                <input
                  id="rfq-email"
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
                  aria-describedby={fieldErrors.email ? 'rfq-email-error' : undefined}
                  className={`mrc-input ${fieldErrors.email ? '!border-[#C93E3C]' : ''}`}
                  placeholder="name@company.com"
                />
                {fieldErrors.email && (
                  <p id="rfq-email-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="rfq-phone" className="block text-sm font-semibold text-[#182230] mb-1.5">
                  Phone Number
                </label>
                <input
                  id="rfq-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearFieldError('phone');
                  }}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={fieldErrors.phone ? 'rfq-phone-error' : undefined}
                  className={`mrc-input ${fieldErrors.phone ? '!border-[#C93E3C]' : ''}`}
                  placeholder="+971 ..."
                />
                {fieldErrors.phone && (
                  <p id="rfq-phone-error" className="mt-1 text-xs font-medium text-[#B2312F]">
                    {fieldErrors.phone}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="rfq-country" className="block text-sm font-semibold text-[#182230] mb-1.5">
                Country
              </label>
              <input
                id="rfq-country"
                name="country"
                autoComplete="country-name"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mrc-input"
                placeholder="United Arab Emirates"
              />
            </div>

            <div>
              <label htmlFor="rfq-notes" className="block text-sm font-semibold text-[#182230] mb-1.5">
                Additional Requirements
              </label>
              <textarea
                id="rfq-notes"
                rows={4}
                value={additionalRequirements}
                onChange={(e) => setAdditionalRequirements(e.target.value)}
                className="mrc-input resize-y"
                placeholder={formsCopy.rfqNotesPlaceholder}
              />
            </div>

            <AttachmentUploader
              id="rfq-attachments"
              value={attachments}
              onChange={setAttachments}
              label={formsCopy.rfqAttachmentLabel}
            />

            <div>
              <label className="flex items-start gap-3 text-sm text-[#4B5868] cursor-pointer">
                <input
                  id="rfq-privacy"
                  type="checkbox"
                  checked={privacyAccepted}
                  onChange={(e) => {
                    setPrivacyAccepted(e.target.checked);
                    clearFieldError('privacyAccepted');
                  }}
                  aria-invalid={Boolean(fieldErrors.privacyAccepted)}
                  aria-describedby={fieldErrors.privacyAccepted ? 'rfq-privacy-error' : undefined}
                  className="mt-1 w-4 h-4 accent-[#C93E3C]"
                />
                <span>
                  {formsCopy.rfqPrivacyPrefix}{' '}
                  <Link to="/privacy-policy" className="underline decoration-[#1A4378] underline-offset-4 text-[#182230]">
                    {formsCopy.rfqPrivacyLinkLabel}
                  </Link>{' '}
                  {formsCopy.rfqPrivacySuffix}
                </span>
              </label>
              {fieldErrors.privacyAccepted && (
                <p id="rfq-privacy-error" className="mt-1.5 text-xs font-medium text-[#B2312F]">
                  {fieldErrors.privacyAccepted}
                </p>
              )}
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting || quoteItems.length === 0}
                className="btn-primary w-full sm:w-auto min-w-[240px] group"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Submitting Request...</span>
                  </>
                ) : (
                  <>
                    <span>{formsCopy.rfqSubmitLabel}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Right: Selected Products Summary */}
          <aside className="order-1 lg:order-2 lg:col-span-5 bg-[#F2F5F8] border border-[#DCE3EC] rounded-[10px] p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-[#182230]">{formsCopy.rfqSelectedHeading}</h2>
              <Link to="/products" className="text-xs font-semibold text-[#182230] underline underline-offset-4">
                {formsCopy.rfqAddMoreLabel}
              </Link>
            </div>

            {quoteItems.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-[#C89028] rounded-lg bg-[#FAFBFC] px-4">
                <p className="text-sm text-[#4B5868]">{formsCopy.rfqEmptyText}</p>
                <Link to="/products" className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm mt-4">
                  {formsCopy.rfqBrowseProductsLabel}
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-[#DCE3EC]">
                {quoteItems.map((item) => (
                  <li key={item.key} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#8A6017]">
                        {item.categoryName}
                      </p>
                      <p className="text-sm font-semibold text-[#182230]">{item.productName}</p>
                      {item.modelLabel && (
                        <p className="text-xs text-[#4B5868] mt-0.5">{item.modelLabel}</p>
                      )}
                      <div className="mt-2.5 inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQuoteQuantity(item.key, Math.max(1, item.quantity - 1))}
                          disabled={item.quantity <= 1}
                          aria-label={`Decrease quantity for ${item.productName}`}
                          className="w-7 h-7 rounded border border-[#C89028]/60 bg-[#FAFBFC] inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-sm font-semibold tabular-nums min-w-[24px] text-center">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuoteQuantity(item.key, item.quantity + 1)}
                          aria-label={`Increase quantity for ${item.productName}`}
                          className="w-7 h-7 rounded border border-[#C89028]/60 bg-[#FAFBFC] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFromQuote(item.key)}
                      aria-label={`Remove ${item.productName}`}
                      className="w-8 h-8 rounded inline-flex items-center justify-center text-[#657283] hover:text-[#C93E3C] hover:bg-[#EDF2F8] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </section>
    </main>
  );
};
