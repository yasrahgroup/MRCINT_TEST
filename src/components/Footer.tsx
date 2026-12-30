import React from 'react';
import { ArrowUp, ArrowUpRight, Mail, MapPin, Phone } from 'lucide-react';
import { safeExternalHref } from '../lib/api.ts';
import { useApp } from '../lib/appContext.tsx';

export const Footer: React.FC = () => {
  const { bootstrap } = useApp();
  const settings = bootstrap?.settings;
  const year = new Date().getFullYear();

  const address = settings?.address || 'Suite 208, Ajman Freezone, Ajman – UAE';
  const email = settings?.email || 'info@mrcint.com';
  const mobile = settings?.mobile || '+971 50 550 8798';
  const mobileHref = settings?.mobileHref || 'tel:+971505508798';
  const landline = settings?.landline || '+971 (04) 254 6217';
  const landlineHref = settings?.landlineHref || 'tel:+97142546217';
  const directionsUrl = settings?.directionsUrl;

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="relative bg-[#F2F5F8]/88 border-t border-[#DCE3EC] text-[#182230] overflow-hidden">
      {/* Subtle restrained tri-color top hairline echoing the MRC emblem */}
      <div
        aria-hidden="true"
        className="h-[3px] w-full bg-gradient-to-r from-[#1A4378] via-[#C89028] to-[#C93E3C]"
      />

      {/* Compact Top Utility Row retaining Back-to-Top */}
      <div className="bg-[#FFFFFF]/65">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-end">

          <button
            type="button"
            onClick={scrollToTop}
            aria-label="Back to top"
            className="group inline-flex items-center gap-2.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1A4378] rounded-full pl-2 pr-0.5 py-0.5"
          >
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#657283] group-hover:text-[#1A4378] transition-colors">
              Back to top
            </span>
            <span className="w-9 h-9 rounded-full border border-[#DCE3EC] bg-[#FAFBFC] flex items-center justify-center text-[#182230] transition-all duration-300 group-hover:border-[#1A4378] group-hover:bg-[#1A4378] group-hover:text-white group-hover:-translate-y-0.5">
              <ArrowUp className="w-3.5 h-3.5 transition-transform duration-300 group-hover:-translate-y-0.5" strokeWidth={2} />
            </span>
          </button>
        </div>
      </div>

      {/* Full-Width Hairlined Contact Ribbon (ONLY hyperlinks in footer) */}
      <div className="border-y border-[#DCE3EC] bg-[#FAFBFC]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-[#DCE3EC]">
            {/* 01: Head Office + Get Directions */}
            <div className="group relative py-5 sm:py-7 pr-4 sm:pr-6 lg:pr-7 flex flex-col justify-between gap-3 sm:gap-4 border-b lg:border-b-0 border-r lg:border-r-0 border-[#DCE3EC]">
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[#1A4378] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[#1A4378]">
                    <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>Head Office</span>
                  </span>
                </div>
                <p className="text-[0.8rem] sm:text-[0.9rem] leading-[1.55] sm:leading-[1.6] text-[#182230]">{address}</p>
              </div>
              {directionsUrl && (
                <a
                  href={safeExternalHref(directionsUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[#1A4378] hover:text-[#C93E3C] transition-colors w-fit"
                >
                  <span>Get Directions</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            {/* 02: Email Desk */}
            <a
              href={`mailto:${email}`}
              className="group relative py-5 sm:py-7 pl-4 sm:pl-6 lg:px-7 flex flex-col justify-between gap-3 sm:gap-4 border-b lg:border-b-0 border-[#DCE3EC] transition-colors hover:bg-white"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[#C89028] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[#8A6017]">
                    <Mail className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>Email Desk</span>
                  </span>
                </div>
                <p className="text-[0.82rem] sm:text-[0.98rem] font-semibold text-[#182230] break-all group-hover:text-[#1A4378] transition-colors">
                  {email}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[#8A6017]">
                <span>Send Email</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </a>

            {/* 03: Direct Mobile */}
            <a
              href={safeExternalHref(mobileHref)}
              className="group relative py-5 sm:py-7 pr-4 sm:pr-6 lg:px-7 flex flex-col justify-between gap-3 sm:gap-4 border-r lg:border-r-0 border-[#DCE3EC] transition-colors hover:bg-white"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[#C93E3C] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[#C93E3C]">
                    <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>Direct Mobile</span>
                  </span>
                </div>
                <p className="text-[0.84rem] sm:text-[1rem] font-semibold text-[#182230] tabular-nums group-hover:text-[#1A4378] transition-colors">
                  {mobile}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[#C93E3C]">
                <span>Call Mobile</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </a>

            {/* 04: Office Landline */}
            <a
              href={safeExternalHref(landlineHref)}
              className="group relative py-5 sm:py-7 pl-4 sm:pl-6 lg:pl-7 flex flex-col justify-between gap-3 sm:gap-4 transition-colors hover:bg-white"
            >
              <span
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-[#1A4378] origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
              />
              <div>
                <div className="flex items-center gap-2 mb-2 sm:mb-3">
                  <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[#1A4378]">
                    <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={2} />
                    <span>Office Landline</span>
                  </span>
                </div>
                <p className="text-[0.84rem] sm:text-[1rem] font-semibold text-[#182230] tabular-nums group-hover:text-[#1A4378] transition-colors">
                  {landline}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[0.72rem] sm:text-xs font-semibold text-[#1A4378]">
                <span>Call Office</span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </span>
            </a>
          </div>
        </div>
      </div>

      {/* Bottom Legal & Credit Baseline (zero hyperlinks) */}
      <div className="bg-[#FFFFFF]/65">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#657283]">
          <p>
            All rights reserved © <span className="tabular-nums">{year}</span> MRC International FZE
          </p>
          <p>Digital Experience by Azaroth Tech-Hive</p>
        </div>
      </div>
    </footer>
  );
};
