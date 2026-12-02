import { useId } from 'react';
import { clsx } from 'clsx';

interface NaviGuideLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  animated?: boolean;
  showWordmark?: boolean;
  wordmarkTone?: 'auto' | 'light' | 'dark';
  subtitle?: string;
  className?: string;
}

const SIZE_MAP = {
  xs: 28,
  sm: 38,
  md: 46,
  lg: 64,
  xl: 88,
} as const;

/**
 * Animated NAVIGUIDE AI Brand Logo:
 * Combines a gradient navigation pin with an AI path node, glowing beacon pulse,
 * and three accessibility arc/node motifs representing Blind, Deaf, and Non-Speaking support.
 */
export function NaviGuideLogo({
  size = 'sm',
  animated = true,
  showWordmark = false,
  wordmarkTone = 'auto',
  subtitle,
  className,
}: NaviGuideLogoProps) {
  const uid = useId().replace(/:/g, '');
  const px = SIZE_MAP[size];

  const textClass =
    wordmarkTone === 'light'
      ? 'text-white'
      : wordmarkTone === 'dark'
        ? 'text-[#101B3D]'
        : 'text-[var(--text-primary)]';

  const subClass =
    wordmarkTone === 'light'
      ? 'text-slate-300'
      : 'text-[var(--text-secondary)]';

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-3 select-none group',
        className
      )}
    >
      <span
        className={clsx(
          'relative inline-flex shrink-0 items-center justify-center transition-transform duration-300',
          animated && 'group-hover:scale-105'
        )}
        style={{ width: px, height: px }}
      >
        {animated && (
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-[#3867FF]/35 via-[#8057F5]/30 to-[#25C9E8]/35 blur-md animate-pulse-beacon"
          />
        )}
        <svg
          width={px}
          height={px}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="NAVIGUIDE AI logo"
          className="relative drop-shadow-md"
        >
          <defs>
            <linearGradient
              id={`ng-bg-${uid}`}
              x1="4"
              y1="4"
              x2="60"
              y2="60"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#3867FF" />
              <stop offset="55%" stopColor="#8057F5" />
              <stop offset="100%" stopColor="#25C9E8" />
            </linearGradient>
            <linearGradient
              id={`ng-pin-${uid}`}
              x1="18"
              y1="10"
              x2="46"
              y2="52"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#E0F2FE" />
            </linearGradient>
          </defs>

          {/* Rounded squircle badge */}
          <rect
            x="3"
            y="3"
            width="58"
            height="58"
            rx="16"
            fill={`url(#ng-bg-${uid})`}
          />
          <rect
            x="4"
            y="4"
            width="56"
            height="56"
            rx="15"
            stroke="#FFFFFF"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />

          {/* Three subtle accessibility arcs/dots (Blind sonar, Deaf wave, Non-Speaking signal) */}
          <path
            d="M14 23C14 17.5 18 13.5 23 12.5"
            stroke="#25C9E8"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeOpacity="0.9"
          />
          <path
            d="M50 23C50 17.5 46 13.5 41 12.5"
            stroke="#FF9B54"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeOpacity="0.9"
          />
          <circle cx="32" cy="53" r="2.6" fill="#12BFA5" />

          {/* Modern Navigation Pin Silhouette */}
          <path
            d="M32 13C23.7157 13 17 19.7157 17 28C17 38.4 32 50 32 50C32 50 47 38.4 47 28C47 19.7157 40.2843 13 32 13Z"
            fill={`url(#ng-pin-${uid})`}
          />

          {/* Glowing AI Spark / Path Star inside pin */}
          <path
            d="M32 20.5L34.1 25.9L39.5 28L34.1 30.1L32 35.5L29.9 30.1L24.5 28L29.9 25.9L32 20.5Z"
            fill="#3867FF"
          />
          <circle cx="32" cy="28" r="2.1" fill="#25C9E8" />
        </svg>
      </span>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={clsx(
              'font-display font-extrabold tracking-tight',
              size === 'xl'
                ? 'text-2xl sm:text-3xl'
                : size === 'lg'
                  ? 'text-xl'
                  : 'text-base sm:text-lg',
              textClass
            )}
          >
            NAVIGUIDE{' '}
            <span className="bg-gradient-to-r from-[#3867FF] via-[#8057F5] to-[#25C9E8] bg-clip-text text-transparent">
              AI
            </span>
          </span>
          {subtitle && (
            <span className={clsx('text-[11px] font-medium mt-0.5', subClass)}>
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}

export function NaviGuideLoader({
  label = 'Loading your personalized NAVIGUIDE AI workspace...',
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[260px] flex flex-col items-center justify-center gap-4 p-8 text-center"
    >
      <div className="animate-float-slow">
        <NaviGuideLogo size="lg" animated />
      </div>
      <p className="text-sm font-semibold text-[var(--text-secondary)] max-w-sm">
        {label}
      </p>
    </div>
  );
}
