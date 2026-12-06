'use client';

import React from 'react';
import { WeatherThemeKey } from '@/lib/weather-data';

export function WeatherIllustration({
  theme,
  className = 'w-20 h-20',
}: {
  theme: WeatherThemeKey;
  className?: string;
}) {
  switch (theme) {
    case 'cloudy':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="24" fill="#94A3B8" fillOpacity="0.16" />
          <path
            d="M22 42h22a9 9 0 0 0 1.4-17.9A13 13 0 0 0 20 26a8 8 0 0 0 2 16Z"
            fill="#CBD5E1"
          />
        </svg>
      );
    case 'rainy':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <path
            d="M20 36h24a8 8 0 0 0 1.2-15.9A12 12 0 0 0 22 22a7.5 7.5 0 0 0-2 14Z"
            fill="#94A3B8"
          />
          <path
            d="M24 42l-2 7M32 42l-2 7M40 42l-2 7"
            stroke="#38BDF8"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'snowy':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <path
            d="M20 35h24a8 8 0 0 0 1.2-15.9A12 12 0 0 0 22 21a7.5 7.5 0 0 0-2 14Z"
            fill="#E0F2FE"
          />
          <circle cx="24" cy="44" r="2.2" fill="#E0F2FE" />
          <circle cx="32" cy="48" r="2.2" fill="#E0F2FE" />
          <circle cx="40" cy="44" r="2.2" fill="#E0F2FE" />
        </svg>
      );
    case 'stormy':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <path
            d="M20 35h24a8 8 0 0 0 1.2-15.9A12 12 0 0 0 22 21a7.5 7.5 0 0 0-2 14Z"
            fill="#64748B"
          />
          <path d="M34 35l-5 9h5l-3 8 9-11h-5l3-6h-4Z" fill="#FBBF24" />
        </svg>
      );
    case 'night':
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="24" fill="#6366F1" fillOpacity="0.18" />
          <path
            d="M40 44a14 14 0 0 1-14-14 14 14 0 0 1 7-12.1A14 14 0 1 0 46.1 39 13.9 13.9 0 0 1 40 44Z"
            fill="#E0E7FF"
          />
        </svg>
      );
    case 'sunny':
    default:
      return (
        <svg viewBox="0 0 64 64" className={className} fill="none" aria-hidden="true">
          <circle cx="32" cy="32" r="24" fill="#FBBF24" fillOpacity="0.18" />
          <circle cx="32" cy="32" r="13" fill="#FBBF24" />
          <path
            d="M32 7v5M32 52v5M7 32h5M52 32h5M14.3 14.3l3.6 3.6M46.1 46.1l3.6 3.6M49.7 14.3l-3.6 3.6M17.9 46.1l-3.6 3.6"
            stroke="#FBBF24"
            strokeWidth="2.75"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}
