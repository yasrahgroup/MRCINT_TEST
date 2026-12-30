import React, { useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export const NotFoundPage: React.FC = () => {
  useEffect(() => {
    document.title = 'Page Not Found | MRC International';
  }, []);

  return (
    <main className="pt-[140px] pb-28 min-h-[75vh] bg-transparent px-4 text-center">
      <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#8A6017] mb-3 tabular-nums">
        404
      </p>
      <h1 className="font-display text-[clamp(2.2rem,4vw,3.6rem)] text-[#182230] font-medium">
        Page Not Found
      </h1>
      <p className="mt-3 text-[#4B5868] max-w-md mx-auto leading-relaxed">
        The page you are looking for may have been moved or is no longer available.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
        <Link to="/" className="btn-primary group">
          <span>Return Home</span>
          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
        <Link to="/products" className="btn-secondary">
          Explore Products
        </Link>
      </div>
    </main>
  );
};
