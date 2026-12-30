import React from 'react';
import { DEFAULT_LOGO_URL as SHARED_DEFAULT_LOGO_URL } from '../../shared/defaults.ts';
import { useApp } from '../lib/appContext.tsx';

export const DEFAULT_LOGO_URL = SHARED_DEFAULT_LOGO_URL;

interface BrandMarkProps {
  logoText?: string;
  logoImageUrl?: string;
  compact?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  logoText,
  logoImageUrl,
  compact = false,
}) => {
  const { bootstrap } = useApp();
  const resolvedText = logoText || bootstrap?.theme.logoText || 'MRC International FZE';
  const resolvedSrc = logoImageUrl || bootstrap?.theme.logoImageUrl || DEFAULT_LOGO_URL;

  return (
    <span className="inline-flex items-center whitespace-nowrap shrink-0">
      <img
        src={resolvedSrc}
        alt={resolvedText}
        referrerPolicy="no-referrer"
        className={`w-auto object-contain transition-all duration-300 ${
          compact ? 'h-8 sm:h-9' : 'h-9 sm:h-11'
        }`}
      />
    </span>
  );
};
