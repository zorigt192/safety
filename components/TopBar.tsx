'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Menu, Navigation, RefreshCw, Search } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import { PushNotifyButton } from '@/components/PushNotifyButton';
import {
  CITIES,
  formatTemp,
  getAqiMeta,
  WEATHER_THEMES,
  WeatherThemeKey,
} from '@/lib/weather-data';

const THEME_KEYS: WeatherThemeKey[] = [
  'sunny',
  'cloudy',
  'rainy',
  'snowy',
  'stormy',
  'night',
];

export function TopBar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const {
    activeCity,
    selectCity,
    activeTheme,
    applyTheme,
    updatedMeta,
    refreshTimestamp,
    tempUnit,
    airFeed,
  } = useWeather();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredCities = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CITIES.slice(0, 6);
    return CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.districtNote.toLowerCase().includes(q)
    );
  }, [query]);

  const handleSelect = (cityId: string) => {
    selectCity(cityId);
    setQuery('');
    setSearchFocused(false);
    inputRef.current?.blur();
  };

  return (
    <header className="px-4 sm:px-8 py-4 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-4 bg-light-background dark:bg-dark-background">
      {/* Left: Location & Timestamp */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Цэс нээх"
          className="lg:hidden p-2 -ml-2 rounded-lg text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
        >
          <Menu className="w-5 h-5" />
        </button>

        <Navigation className="w-[18px] h-[18px] text-primary dark:text-rainy-accent shrink-0 fill-current" />

        <div className="min-w-0">
          <h1 className="font-headline text-[18px] leading-[24px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
            {activeCity.name}, {activeCity.country}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="truncate tabular-nums">
              Шинэчлэгдсэн {updatedMeta.dateTimeLabel}
              {updatedMeta.relativeLabel ? ` (${updatedMeta.relativeLabel})` : ''} · 10 мин тутамд
            </span>
            {updatedMeta.isStale && (
              <span className="text-warning font-semibold whitespace-nowrap">
                · Хуучирсан
              </span>
            )}
            <button
              type="button"
              onClick={refreshTimestamp}
              title="Мэдээлэл шинэчлэх"
              aria-label="Мэдээлэл шинэчлэх"
              className="p-0.5 rounded hover:text-primary dark:hover:text-rainy-accent transition-colors shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${airFeed.loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Right: Search, 6-Theme Switcher & Actions */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto min-w-0">
        {/* Search Input with Live Dropdown */}
        <div className="relative w-full sm:w-56 min-w-0">
          <Search className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchFocused(false);
                inputRef.current?.blur();
              } else if (e.key === 'Enter' && filteredCities.length > 0) {
                handleSelect(filteredCities[0].id);
              }
            }}
            placeholder="Хот, дүүрэг хайх..."
            aria-label="Хот хайх"
            className="w-full h-9 pl-9 pr-3 rounded-[10px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[13px] leading-[18px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary"
          />

          {searchFocused && (
            <div className="absolute left-0 right-0 top-full mt-2 z-40 rounded-[14px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shadow-xl overflow-hidden">
              {filteredCities.length === 0 ? (
                <p className="px-3 py-3 text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Тохирох байршил олдсонгүй
                </p>
              ) : (
                <ul className="max-h-64 overflow-y-auto divide-y divide-light-outline-variant/50 dark:divide-dark-outline-variant/50">
                  {filteredCities.map((city) => {
                    const aqiMeta = getAqiMeta(city.aqi);
                    return (
                      <li key={city.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelect(city.id);
                          }}
                          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                              {city.name}
                            </p>
                            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                              {city.districtNote}
                            </p>
                          </div>
                          <span className={`text-[12px] font-medium tabular-nums shrink-0 ${aqiMeta.textClass}`}>
                            AQI {city.aqi} · {formatTemp(city.tempC, tempUnit)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* 6-Theme Switcher */}
        <div
          className="flex items-center gap-0.5 p-1 h-9 rounded-full bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto max-w-full"
          role="tablist"
          aria-label="Динамик загвар"
        >
          {THEME_KEYS.map((key) => {
            const preset = WEATHER_THEMES[key];
            const isSelected = activeTheme === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => applyTheme(key)}
                className={`h-full px-2.5 rounded-full font-label text-[12px] leading-[16px] font-medium transition-colors whitespace-nowrap shrink-0 flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isSelected
                    ? 'bg-primary text-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PushNotifyButton />
          <PWAInstallButton />
        </div>
      </div>
    </header>
  );
}
