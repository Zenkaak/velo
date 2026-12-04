'use client';

import { useId } from 'react';

type VeloLogoVariant = 'brand' | 'gold' | 'mono' | 'light';

type VeloMarkProps = {
  size?: number;
  variant?: VeloLogoVariant;
  boxed?: boolean;
  className?: string;
};

export function VeloMark({
  size = 28,
  variant = 'brand',
  boxed = false,
  className = '',
}: VeloMarkProps) {
  const uid = useId().replace(/:/g, '');

  const palette =
    variant === 'gold'
      ? {
          bg0: '#201b12',
          bg1: '#0e0c08',
          foldL: '#8a651d',
          foldR: '#b88928',
          left0: '#f5d47a',
          left1: '#d4a336',
          left2: '#9a701c',
          right0: '#ffe9a8',
          right1: '#e4b749',
          right2: '#c59227',
        }
      : variant === 'light'
        ? {
            bg0: 'rgba(255,255,255,0.14)',
            bg1: 'rgba(255,255,255,0.06)',
            foldL: 'rgba(255,255,255,0.52)',
            foldR: 'rgba(255,255,255,0.68)',
            left0: 'rgba(255,255,255,0.92)',
            left1: 'rgba(255,255,255,0.82)',
            left2: 'rgba(255,255,255,0.72)',
            right0: '#ffffff',
            right1: '#ffffff',
            right2: 'rgba(255,255,255,0.9)',
          }
        : variant === 'mono'
          ? {
              bg0: '#18181b',
              bg1: '#0c0c0f',
              foldL: '#52525b',
              foldR: '#3f3f46',
              left0: '#27272a',
              left1: '#18181b',
              left2: '#09090b',
              right0: '#3f3f46',
              right1: '#18181b',
              right2: '#09090b',
            }
          : {
              bg0: '#1f1f24',
              bg1: '#0b0b0e',
              foldL: '#7f0d1b',
              foldR: '#c8162b',
              left0: '#ed4f61',
              left1: '#d81b32',
              left2: '#9b0d1f',
              right0: '#ff846d',
              right1: '#f43f58',
              right2: '#d81b32',
            };

  return (
    <svg
      width={size}
      height={size}
      viewBox={boxed ? '0 0 512 512' : '78 108 356 312'}
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        {boxed && (
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.bg0} />
            <stop offset="100%" stopColor={palette.bg1} />
          </linearGradient>
        )}
        <linearGradient id={`${uid}-fl`} x1="176" y1="128" x2="256" y2="274" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.foldL} />
          <stop offset="100%" stopColor={palette.foldR} />
        </linearGradient>
        <linearGradient id={`${uid}-fr`} x1="336" y1="128" x2="256" y2="274" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.foldL} />
          <stop offset="100%" stopColor={palette.foldR} />
        </linearGradient>
        <linearGradient id={`${uid}-l`} x1="108" y1="128" x2="258" y2="394" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.left0} />
          <stop offset="48%" stopColor={palette.left1} />
          <stop offset="100%" stopColor={palette.left2} />
        </linearGradient>
        <linearGradient id={`${uid}-r`} x1="404" y1="128" x2="226" y2="394" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.right0} />
          <stop offset="55%" stopColor={palette.right1} />
          <stop offset="100%" stopColor={palette.right2} />
        </linearGradient>
      </defs>
      {boxed && <rect width="512" height="512" rx="122" fill={`url(#${uid}-bg)`} />}
      <path
        d="M174 134C202 134 236 184 256 238C242 216 214 218 206 244L162 152C160 142 165 134 174 134Z"
        fill={`url(#${uid}-fl)`}
      />
      <path
        d="M338 134C310 134 276 184 256 238C270 216 298 218 306 244L350 152C352 142 347 134 338 134Z"
        fill={`url(#${uid}-fr)`}
      />
      <path
        d="M104 134H174C162 136 160 150 166 164L262 356L230 394L104 134Z"
        fill={`url(#${uid}-l)`}
      />
      <path
        d="M408 134H338C350 136 352 150 346 164L230 394H282L408 134Z"
        fill={`url(#${uid}-r)`}
      />
    </svg>
  );
}

type VeloLogoProps = {
  size?: 'sm' | 'md' | 'lg';
  variant?: VeloLogoVariant;
  boxed?: boolean;
  tone?: 'auto' | 'dark' | 'light';
  className?: string;
};

export function VeloLogo({
  size = 'md',
  variant = 'brand',
  boxed = true,
  tone = 'auto',
  className = '',
}: VeloLogoProps) {
  const iconSize = size === 'sm' ? 24 : size === 'lg' ? 36 : 30;
  return (
    <span className={`velo-logo-lockup is-${size} is-tone-${tone}${className ? ` ${className}` : ''}`}>
      <VeloMark size={iconSize} variant={variant} boxed={boxed} />
      <span className="velo-logo-word">
        VELO<span className="velo-logo-dot">.</span>
      </span>
    </span>
  );
}
