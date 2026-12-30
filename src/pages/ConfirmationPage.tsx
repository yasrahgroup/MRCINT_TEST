import React, { useEffect } from 'react';
import { ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../lib/appContext.tsx';

export const ConfirmationPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { bootstrap } = useApp();

  const ref = searchParams.get('ref') || '';
  const type = searchParams.get('type') === 'rfq' ? 'rfq' : 'enquiry';
  const emailStatus = (searchParams.get('emailStatus') || 'QUEUED').toUpperCase();
  const ackEmailStatus = (searchParams.get('ackEmailStatus') || '').toUpperCase();

  useEffect(() => {
    document.title = 'Request Received | MRC International';
  }, []);

  return (
    <main className="pt-[118px] pb-24 min-h-[82vh] bg-transparent px-4 sm:px-6">
      <div className="max-w-[660px] mx-auto bg-[#FFFFFF] border border-[#C89028]/50 rounded-[12px] p-8 sm:p-12 text-center">
        <div className="w-14 h-14 mx-auto rounded-full bg-[#EDF2F8] flex items-center justify-center mb-6">
          <CheckCircle2 className="w-7 h-7 text-[#182230]" strokeWidth={1.7} />
        </div>

        <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6017] mb-2">
          {type === 'rfq' ? 'Quotation Request Saved' : 'Enquiry Saved'}
        </p>

        <h1 className="font-display text-[clamp(2rem,3.6vw,2.8rem)] leading-tight text-[#182230] font-medium">
          Thank you for reaching out.
        </h1>

        <p className="mt-4 text-[0.98rem] leading-relaxed text-[#4B5868] max-w-lg mx-auto">
          {type === 'rfq'
            ? 'Your multi-product quotation request has been recorded in our system. Submitting a quotation request does not create a payment obligation.'
            : 'Your enquiry has been recorded and assigned for review by our team in Ajman, United Arab Emirates.'}
        </p>

        {ref && (
          <div className="mt-7 inline-block px-6 py-3.5 rounded-lg bg-[#F2F5F8] border border-[#C89028]/55">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#657283]">
              Reference Number
            </span>
            <span className="block mt-1 text-lg sm:text-xl font-bold text-[#182230] tabular-nums tracking-wide">
              {ref}
            </span>
          </div>
        )}

        <div className="mt-7 p-4 rounded-lg bg-[#FAFBFC] border border-[#DCE3EC] text-xs sm:text-sm text-[#4B5868] text-left flex items-start gap-3">
          <Mail className="w-4.5 h-4.5 text-[#8A6017] shrink-0 mt-0.5" />
          <div className="leading-relaxed space-y-1">
            <p>
              {emailStatus === 'SENT'
                ? `Notification dispatched to ${bootstrap?.settings.email || 'info@mrcint.com'}.`
                : emailStatus === 'FAILED'
                ? `Your record is safely saved. Outbound email notification experienced a delivery issue and can be retried by our team inside the CMS.`
                : `Your record is safely saved and queued in the notification outbox for delivery to ${bootstrap?.settings.email || 'info@mrcint.com'} once SMTP or Resend credentials are configured on the server.`}
            </p>
            {ackEmailStatus === 'SENT' && (
              <p className="text-[#1E6B47] font-medium">
                A confirmation email has also been sent to your email address.
              </p>
            )}
            {ackEmailStatus === 'FAILED' && (
              <p className="text-[#8A6017]">
                We could not send your confirmation email right now, but your request is safely saved and our team can follow up directly.
              </p>
            )}
          </div>
        </div>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
          <Link to="/products" className="btn-primary group">
            <span>Browse Products</span>
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
          <Link to="/" className="btn-secondary">
            Return Home
          </Link>
        </div>
      </div>
    </main>
  );
};
