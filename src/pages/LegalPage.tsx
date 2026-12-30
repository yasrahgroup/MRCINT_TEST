import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/appContext.tsx';

interface LegalPageProps {
  slug: 'privacy-policy' | 'terms-and-conditions';
}

export const LegalPage: React.FC<LegalPageProps> = ({ slug }) => {
  const { bootstrap } = useApp();
  const page = bootstrap?.pages[slug];

  useEffect(() => {
    document.title = page?.seoTitle || `${slug === 'privacy-policy' ? 'Privacy Policy' : 'Terms and Conditions'} | MRC International`;
  }, [page?.seoTitle, slug]);

  return (
    <main className="pt-[72px] min-h-screen bg-transparent">
      <section className="bg-[#F2F5F8] border-b border-[#DCE3EC] py-8 sm:py-10">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-10">
          <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-[#4B5868] mb-4 flex items-center gap-2">
            <Link to="/" className="hover:text-[#182230]">
              Home
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-[#182230] font-medium">
              {page?.title || (slug === 'privacy-policy' ? 'Privacy Policy' : 'Terms and Conditions')}
            </span>
          </nav>
          <h1 className="font-display text-[clamp(2rem,3.6vw,3.1rem)] text-[#182230] font-medium">
            {page?.title || (slug === 'privacy-policy' ? 'Privacy Policy' : 'Terms and Conditions')}
          </h1>
        </div>
      </section>

      <section className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-10 py-14 space-y-10">
        {(page?.sections || []).map((section) => (
          <article key={section.id} className="pb-8 border-b border-[#DCE3EC] last:border-b-0">
            <h2 className="font-display text-2xl text-[#182230] font-medium">{section.title}</h2>
            <p className="mt-3 text-[1rem] leading-[1.75] text-[#4B5868] whitespace-pre-line">
              {section.body}
            </p>
          </article>
        ))}
      </section>
    </main>
  );
};
