import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Minus, Plus, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { AttachmentUploader, type PendingAttachment } from '../components/AttachmentUploader.tsx';
import { apiRequest } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';

export const RequestQuotePage: React.FC = () => {
  const navigate = useNavigate();
  const { quoteItems, updateQuoteQuantity, removeFromQuote, clearQuote } = useApp();

  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('United Arab Emirates');
  const [additionalRequirements, setAdditionalRequirements] = useState('');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(`rfq-${crypto.randomUUID()}`);

  useEffect(() => {
    document.title = 'Request a Quotation | MRC International';
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (quoteItems.length === 0) {
      setError('Please add at least one product before submitting your quotation request.');
      return;
    }
    if (!privacyAccepted) {
      setError('Please acknowledge the privacy notice to submit your request.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        referenceNumber: string;
        emailStatus: string;
        ackEmailStatus?: string;
      }>('/api/public/rfq', {
        method: 'POST',
        body: {
          fullName: fullName.trim(),
          companyName: companyName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          country: country.trim(),
          additionalRequirements: additionalRequirements.trim(),
          idempotencyKey: idempotencyKeyRef.current,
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
            <span className="text-[#182230] font-medium">Request a Quote</span>
          </nav>
          <h1 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] text-[#182230] font-medium">
            Request for Quotation
          </h1>
          <p className="mt-2 text-[#4B5868] max-w-2xl">
            Complete your contact details below. Submitting a quotation request does not create any payment obligation.
          </p>
        </div>
      </section>

      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-10 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left: Form */}
          <form
            onSubmit={handleSubmit}
            className="order-2 lg:order-1 lg:col-span-7 bg-[#FFFFFF] border border-[#DCE3EC] rounded-[10px] p-6 sm:p-8 space-y-5"
          >
            <h2 className="font-display text-2xl text-[#182230]">Contact Information</h2>

            {error && (
              <div role="alert" className="p-4 rounded-lg bg-[#EDF2F8] border border-[#C93E3C] text-sm text-[#182230]">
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
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mrc-input"
                  placeholder="Your full name"
                />
              </div>

              <div>
                <label htmlFor="rfq-company" className="block text-sm font-semibold text-[#182230] mb-1.5">
                  Company Name
                </label>
                <input
                  id="rfq-company"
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
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mrc-input"
                  placeholder="name@company.com"
                />
              </div>

              <div>
                <label htmlFor="rfq-phone" className="block text-sm font-semibold text-[#182230] mb-1.5">
                  Phone Number
                </label>
                <input
                  id="rfq-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mrc-input"
                  placeholder="+971 ..."
                />
              </div>
            </div>

            <div>
              <label htmlFor="rfq-country" className="block text-sm font-semibold text-[#182230] mb-1.5">
                Country
              </label>
              <input
                id="rfq-country"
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
                placeholder="Share preferred models, delivery destination, target timelines, or application notes..."
              />
            </div>

            <AttachmentUploader
              id="rfq-attachments"
              value={attachments}
              onChange={setAttachments}
              label="Attach BOQ, Specs, or Drawings (optional)"
            />

            <label className="flex items-start gap-3 text-sm text-[#4B5868] cursor-pointer">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(e) => setPrivacyAccepted(e.target.checked)}
                className="mt-1 w-4 h-4 accent-[#C93E3C]"
              />
              <span>
                I acknowledge the{' '}
                <Link to="/privacy-policy" className="underline decoration-[#1A4378] underline-offset-4 text-[#182230]">
                  Privacy Policy
                </Link>{' '}
                and understand this request is for a non-binding commercial quotation.
              </span>
            </label>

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
                    <span>Submit Quotation Request</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Right: Selected Products Summary */}
          <aside className="order-1 lg:order-2 lg:col-span-5 bg-[#F2F5F8] border border-[#DCE3EC] rounded-[10px] p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-[#182230]">Selected Products</h2>
              <Link to="/products" className="text-xs font-semibold text-[#182230] underline underline-offset-4">
                Add more
              </Link>
            </div>

            {quoteItems.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-[#C89028] rounded-lg bg-[#FAFBFC] px-4">
                <p className="text-sm text-[#4B5868]">Your quote list is currently empty.</p>
                <Link to="/products" className="btn-primary !min-h-[42px] !py-2 !px-5 !text-sm mt-4">
                  Browse Products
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
                          aria-label="Decrease quantity"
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
                          aria-label="Increase quantity"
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
