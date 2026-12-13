import React, { useState } from 'react';

interface LogoProps {
  className?: string;
  variant?: 'auto' | 'blue' | 'white';
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<NonNullable<LogoProps['size']>, { icon: string; text: string }> = {
  sm: { icon: 'h-7 w-7', text: 'text-lg' },
  md: { icon: 'h-8 w-8', text: 'text-xl' },
  lg: { icon: 'h-10 w-10', text: 'text-2xl' },
};

const FallbackSymbol: React.FC<{ variant: 'blue' | 'white'; className: string }> = ({
  variant,
  className,
}) => {
  const isBlue = variant === 'blue';
  return (
    <svg
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`trimo-fb-${variant}`} x1="0%" y1="0%" x2="100%" y2="100%">
          {isBlue ? (
            <>
              <stop offset="0%" stopColor="#01ccfe" />
              <stop offset="50%" stopColor="#0042d4" />
              <stop offset="100%" stopColor="#0a0164" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#dbeafe" />
            </>
          )}
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#trimo-fb-${variant})`} />
      <g fill={isBlue ? '#ffffff' : '#0042d4'}>
        <path d="M14 22 H35 C36.5 22 37.5 21.5 38.5 20.5 L48 11 A3.5 3.5 0 0 1 53 16 L42 26.5 C40.5 28 38.5 29 36 29 H14 A3.5 3.5 0 0 1 14 22 Z" />
        <rect x="11" y="33" width="42" height="7" rx="3.5" />
        <rect x="11" y="44" width="42" height="7" rx="3.5" />
      </g>
    </svg>
  );
};

const Logo: React.FC<LogoProps> = ({
  className = '',
  variant = 'auto',
  showWordmark = true,
  size = 'md',
}) => {
  const [blueError, setBlueError] = useState(false);
  const [whiteError, setWhiteError] = useState(false);

  const dims = SIZE_CLASSES[size];
  const wordmarkTone =
    variant === 'white'
      ? 'text-white'
      : variant === 'blue'
        ? 'text-slate-900'
        : 'text-slate-900 dark:text-white';

  const renderBlueIcon = (visibilityClass: string) =>
    blueError ? (
      <FallbackSymbol
        variant="blue"
        className={`${dims.icon} rounded-lg shrink-0 ${visibilityClass}`}
      />
    ) : (
      <img
        src="/trimo-logo-blue-v2.png"
        alt={showWordmark ? '' : 'TRIMO'}
        aria-hidden={showWordmark}
        referrerPolicy="no-referrer"
        onError={() => setBlueError(true)}
        className={`${dims.icon} rounded-lg object-contain shrink-0 ${visibilityClass}`}
      />
    );

  const renderWhiteIcon = (visibilityClass: string) =>
    whiteError ? (
      <FallbackSymbol
        variant="white"
        className={`${dims.icon} rounded-lg shrink-0 ${visibilityClass}`}
      />
    ) : (
      <img
        src="/trimo-logo-white-v2.png"
        alt={showWordmark ? '' : 'TRIMO'}
        aria-hidden={showWordmark}
        referrerPolicy="no-referrer"
        onError={() => setWhiteError(true)}
        className={`${dims.icon} rounded-lg object-contain shrink-0 ring-1 ring-white/15 ${visibilityClass}`}
      />
    );

  return (
    <span className={`inline-flex items-center gap-2.5 select-none shrink-0 ${className}`}>
      {variant === 'blue' && renderBlueIcon('block')}
      {variant === 'white' && renderWhiteIcon('block')}
      {variant === 'auto' && (
        <>
          {renderBlueIcon('block dark:hidden')}
          {renderWhiteIcon('hidden dark:block')}
        </>
      )}
      {showWordmark && (
        <span
          className={`font-bold tracking-tight leading-none whitespace-nowrap ${dims.text} ${wordmarkTone}`}
        >
          TRIMO
        </span>
      )}
    </span>
  );
};

export default Logo;
