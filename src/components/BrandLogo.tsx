import React from 'react';

interface BrandLogoProps {
  size?: number;
  logoOverride?: string;
  className?: string;
  variant?: 'icon' | 'wordmark';
  tone?: 'auto' | 'light' | 'dark';
}

const C_PATH =
  'M 58 16 H 35 C 20 16 10 26 10 41 V 59 C 10 74 20 84 35 84 H 58 V 67 H 36 C 30 67 27 64 27 58 V 42 C 27 36 30 33 36 33 H 58 V 16 Z';

const P_PATH =
  'M 63 16 H 93 C 106 16 114 24 114 37 C 114 50 106 58 93 58 H 80 V 84 H 63 V 16 Z M 80 31 V 43 H 91 C 95.5 43 98 40.5 98 37 C 98 33.5 95.5 31 91 31 H 80 Z';

const A_ORANGE_PATH =
  'M 102 84 L 129 16 H 145 L 157.9 48.5 L 145.6 58.0 H 128.4 L 119 84 Z M 137 34 L 132.0 48 H 142.0 Z';

const A_CUT_PATH = 'M 147.1 62.0 L 159.5 52.5 L 172 84 H 155 Z';

const AI_STAR_PATH =
  'M 137 61.5 C 138.2 68.5 140.5 71.0 147.0 72.5 C 140.5 74.0 138.2 76.5 137 83.5 C 135.8 76.5 133.5 74.0 127.0 72.5 C 133.5 71.0 135.8 68.5 137 61.5 Z';

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 28,
  className = '',
  variant = 'icon',
  tone = 'auto',
}) => {
  const toneClass =
    tone === 'light'
      ? 'text-[#1E293B]'
      : tone === 'dark'
        ? 'text-white'
        : 'text-[#1E293B] dark:text-white';

  const iconHeight = Math.max(18, size);
  const iconWidth = Math.round((iconHeight / 100) * 182);

  const monogramSvg = (
    <svg
      width={iconWidth}
      height={iconHeight}
      viewBox="0 0 182 100"
      fill="none"
      role="img"
      aria-label="Code Pack AI"
      className="shrink-0"
    >
      <path d={C_PATH} fill="#F97316" />
      <path d={P_PATH} fill="currentColor" fillRule="evenodd" clipRule="evenodd" />
      <path d={A_ORANGE_PATH} fill="#F97316" fillRule="evenodd" clipRule="evenodd" />
      <path d={A_CUT_PATH} fill="currentColor" />
      <path d={AI_STAR_PATH} fill="#F97316" />
    </svg>
  );

  if (variant === 'wordmark') {
    const textSizeClass = size >= 30 ? 'text-lg sm:text-xl' : 'text-base sm:text-lg';
    return (
      <span className={`inline-flex items-center gap-2.5 shrink-0 ${toneClass} transition-colors ${className}`}>
        {monogramSvg}
        <span
          dir="ltr"
          className={`font-['Outfit','Plus_Jakarta_Sans',sans-serif] font-extrabold tracking-tight whitespace-nowrap leading-none ${textSizeClass}`}
        >
          Code Pack <span className="text-[#F97316]">AI</span>
        </span>
      </span>
    );
  }

  return (
    <span dir="ltr" className={`inline-flex items-center shrink-0 ${toneClass} transition-colors ${className}`}>
      {monogramSvg}
    </span>
  );
};
