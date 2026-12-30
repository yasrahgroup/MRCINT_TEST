import React from 'react';

export const DEFAULT_LOGO_URL = '/assets/aistudio/mrc-logo-4-blue-global-4_c702b543.png';

interface BrandMarkProps {
  logoText?: string;
  logoImageUrl?: string;
  compact?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  logoText = 'MRC International FZE',
  logoImageUrl,
  compact = false,
}) => {
  const src = logoImageUrl || DEFAULT_LOGO_URL;

  return (
    <span className="inline-flex items-center whitespace-nowrap shrink-0">
      <img
        src={src}
        alt={logoText}
        referrerPolicy="no-referrer"
        className={`w-auto object-contain transition-all duration-300 ${
          compact ? 'h-8 sm:h-9' : 'h-9 sm:h-11'
        }`}
      />
    </span>
  );
};
