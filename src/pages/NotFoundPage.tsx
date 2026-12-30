import React, { useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/appContext.tsx';
import { resolveSiteUiCopy } from '../../shared/defaults.ts';

export const NotFoundPage: React.FC = () => {
  const { bootstrap } = useApp();
  const copy = resolveSiteUiCopy(bootstrap?.settings.uiCopy).notFound;

  useEffect(() => {
    document.title = `${copy.heading} | ${bootstrap?.settings.companyName || 'MRC International'}`;
  }, [copy.heading, bootstrap?.settings.companyName]);

  return (
    <main className="pt-[140px] pb-28 min-h-[75vh] bg-transparent px-4 text-center">
      <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6017] mb-3 tabular-nums">
        {copy.code}
      </p>
      <h1 className="font-display text-[clamp(2.2rem,4vw,3.6rem)] text-[#182230] font-medium">
        {copy.heading}
      </h1>
      <p className="mt-3 text-[#4B5868] max-w-md mx-auto leading-relaxed">
        {copy.body}
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
        <Link to="/" className="btn-primary group">
          <span>{copy.returnHomeLabel}</span>
          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
        <Link to="/products" className="btn-secondary">
          {copy.exploreProductsLabel}
        </Link>
      </div>
    </main>
  );
};
