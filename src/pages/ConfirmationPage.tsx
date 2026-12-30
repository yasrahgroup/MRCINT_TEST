import React, { useEffect } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, Mail, Phone } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { safeExternalHref } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';

export const ConfirmationPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { bootstrap } = useApp();

  const ref = searchParams.get('ref') || '';
  const type = searchParams.get('type') === 'rfq' ? 'rfq' : 'enquiry';
  const emailStatus = (searchParams.get('emailStatus') || 'QUEUED').toUpperCase();
  const ackEmailStatus = (searchParams.get('ackEmailStatus') || '').toUpperCase();
  const isDuplicate = searchParams.get('duplicate') === '1';

  const contactEmail = bootstrap?.settings.email || 'info@mrcint.com';
  const contactMobile = bootstrap?.settings.mobile || '+971 50 550 8798';
  const contactMobileHref = safeExternalHref(bootstrap?.settings.mobileHref || 'tel:+971505508798');

  const isSent = emailStatus === 'SENT';
  const isFailed = emailStatus === 'FAILED';

  useEffect(() => {
    document.title =
      type === 'rfq'
        ? 'Quotation Request Received | MRC International'
        : 'Enquiry Received | MRC International';
  }, [type]);

  return (
    <main className="pt-[118px] pb-24 min-h-[82vh] bg-transparent px-4 sm:px-6">
      <div className="max-w-[680px] mx-auto bg-[#FFFFFF] border border-[#C89028]/50 rounded-[12px] p-8 sm:p-12 text-center">
        <div
          className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center mb-6 ${
            isSent
              ? 'bg-[#E6F4EC] text-[#1E6B47]'
              : isFailed
              ? 'bg-[#FBF1F0] text-[#B2312F]'
              : 'bg-[#EDF2F8] text-[#182230]'
          }`}
        >
          {isSent ? (
            <CheckCircle2 className="w-7 h-7" strokeWidth={1.7} />
          ) : isFailed ? (
            <AlertTriangle className="w-7 h-7" strokeWidth={1.7} />
          ) : (
            <Clock3 className="w-7 h-7" strokeWidth={1.7} />
          )}
        </div>

        <p
          className={`text-xs font-semibold tracking-[0.14em] uppercase mb-2 ${
            isFailed ? 'text-[#B2312F]' : 'text-[#8A6017]'
          }`}
        >
          {type === 'rfq' ? 'Quotation Request Recorded' : 'Enquiry Recorded'}
        </p>

        <h1 className="font-display text-[clamp(2rem,3.6vw,2.8rem)] leading-tight text-[#182230] font-medium">
          {isDuplicate ? 'Your request is already on file.' : 'Thank you for reaching out.'}
        </h1>

        <p className="mt-4 text-[0.98rem] leading-relaxed text-[#4B5868] max-w-lg mx-auto">
          {type === 'rfq'
            ? 'Your multi-product quotation request has been recorded with the reference below. Submitting a quotation request does not create a payment obligation.'
            : 'Your enquiry has been recorded and assigned for review by our team in Ajman, United Arab Emirates.'}
        </p>

        {isDuplicate && (
          <p className="mt-2 text-xs text-[#657283] max-w-md mx-auto">
            We detected a duplicate submission and kept your original request without creating a second copy.
          </p>
        )}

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

        <div
          role={isFailed ? 'alert' : 'status'}
          className={`mt-7 p-4 rounded-lg border text-xs sm:text-sm text-left flex items-start gap-3 ${
            isSent
              ? 'bg-[#F3FAF6] border-[#B7DFC7] text-[#1E4B35]'
              : isFailed
              ? 'bg-[#FBF1F0] border-[#E3B2B0] text-[#7D2321]'
              : 'bg-[#FAFBFC] border-[#DCE3EC] text-[#4B5868]'
          }`}
        >
          {isFailed ? (
            <AlertTriangle className="w-4.5 h-4.5 text-[#B2312F] shrink-0 mt-0.5" />
          ) : (
            <Mail className={`w-4.5 h-4.5 shrink-0 mt-0.5 ${isSent ? 'text-[#1E6B47]' : 'text-[#8A6017]'}`} />
          )}
          <div className="leading-relaxed space-y-1.5">
            <p className="font-medium">
              {isSent
                ? `Our commercial team at ${contactEmail} has been notified.`
                : isFailed
                ? `Your request is saved with the reference number above, but our automated email notification could not be delivered right now.`
                : `Your request is saved and queued for our commercial team at ${contactEmail}. Email confirmation is temporarily pending.`}
            </p>

            {ackEmailStatus === 'SENT' && (
              <p className="text-[#1E6B47]">
                A copy of your {type === 'rfq' ? 'quotation request' : 'enquiry'} has been emailed to you.
              </p>
            )}
            {ackEmailStatus === 'FAILED' && (
              <p className="text-[#8A6017]">
                We could not send your confirmation copy right now. Please save the reference number above for your records.
              </p>
            )}

            {(isFailed || !isSent) && (
              <p className="text-[#4B5868] pt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>Need urgent assistance? Contact us directly:</span>
                <a
                  href={`mailto:${contactEmail}${ref ? `?subject=${encodeURIComponent(`Follow-up: ${ref}`)}` : ''}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#182230] underline underline-offset-2 hover:text-[#C93E3C]"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{contactEmail}</span>
                </a>
                <a
                  href={contactMobileHref}
                  className="inline-flex items-center gap-1 font-semibold text-[#182230] underline underline-offset-2 hover:text-[#C93E3C] tabular-nums"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{contactMobile}</span>
                </a>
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
