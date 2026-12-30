import React from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/authContext.tsx';

export const PreviewReturnBar: React.FC = () => {
  const { isAuthenticated, includeDrafts, setIncludeDrafts, setPreviewMode } = useAuth();

  if (!isAuthenticated) return null;

  return (
    <div
      role="region"
      aria-label="CMS Preview Controls"
      className="fixed bottom-3.5 left-3.5 sm:bottom-6 sm:left-6 z-50 flex items-center gap-1.5 sm:gap-2 p-1.5 rounded-full bg-[var(--color-surface)]/95 backdrop-blur-xl border border-[var(--color-border)] shadow-[0_14px_34px_-10px_rgba(24,34,48,0.28)] no-print"
    >
      <Link
        to="/admin"
        onClick={() => setPreviewMode(false)}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--color-navy)] text-white text-xs sm:text-[0.8rem] font-semibold hover:bg-[var(--color-navy-hover)] transition-colors whitespace-nowrap"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to CMS</span>
      </Link>

      <button
        type="button"
        onClick={() => setIncludeDrafts(!includeDrafts)}
        aria-pressed={includeDrafts}
        title="Toggle unpublished draft preview"
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
          includeDrafts
            ? 'bg-[var(--color-navy-tint)] text-[var(--color-navy)]'
            : 'text-[var(--color-text-secondary)] hover:text-[var(--color-ink)]'
        }`}
      >
        {includeDrafts ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        <span className="hidden sm:inline">{includeDrafts ? 'Drafts Visible' : 'Live Only'}</span>
        <span className="sm:hidden">{includeDrafts ? 'Drafts' : 'Live'}</span>
      </button>
    </div>
  );
};
