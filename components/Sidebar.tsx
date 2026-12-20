'use client';

import React from 'react';
import {
  Building2,
  Calendar,
  Clock,
  Home,
  Radar,
  ShoppingBag,
  SlidersHorizontal,
  Wind,
  X,
} from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { formatTemp, getAqiMeta, NavSection } from '@/lib/weather-data';

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Самбар', icon: Home },
  { id: 'hourly', label: 'Цагаар', icon: Clock },
  { id: 'weekly', label: '7 хоног', icon: Calendar },
  { id: 'radar', label: 'Газрын зураг', icon: Radar },
  { id: 'cities', label: 'Хотууд', icon: Building2 },
  { id: 'products', label: 'Бараа', icon: ShoppingBag },
  { id: 'settings', label: 'Тохиргоо', icon: SlidersHorizontal },
];

export function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const {
    activeNav,
    setActiveNav,
    savedCities,
    activeCity,
    selectCity,
    effectiveSnapshot,
    airFeed,
    tempUnit,
    cart,
  } = useWeather();

  const totalCartItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleNavClick = (id: NavSection) => {
    setActiveNav(id);
    onCloseMobile();
  };

  const handleCityClick = (cityId: string) => {
    selectCity(cityId);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full">
      <div className="flex flex-col gap-8">
        {/* Brand */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
          >
            <div className="w-9 h-9 rounded-[14px] bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Wind className="w-[18px] h-[18px]" />
            </div>
            <div>
              <p className="font-headline text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                ARAAP UB
              </p>
              <p className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                Агаар ба цаг агаар
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Цэс хаах"
            className="lg:hidden p-2 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex flex-col gap-1" aria-label="Үндсэн цэс">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-[14px] font-label text-[14px] leading-[18px] font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? 'bg-primary text-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'products' && totalCartItems > 0 && (
                  <span
                    className={`text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {totalCartItems}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Saved Cities Quick List */}
      <div className="flex flex-col gap-2.5 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant min-w-0">
        <span className="font-label text-[11px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tracking-wider uppercase px-1">
          ХАДГАЛСАН
        </span>
        <div className="flex flex-col gap-1 min-w-0">
          {savedCities.map((city) => {
            const isSelected = activeCity.id === city.id;
            const isUbLive =
              city.id === 'ulaanbaatar' &&
              (airFeed.avgAqi !== null || airFeed.weather !== null);
            const displayAqi = isUbLive && airFeed.avgAqi ? airFeed.avgAqi : city.id === activeCity.id ? effectiveSnapshot.aqi : city.aqi;
            const displayTemp = isUbLive && airFeed.weather ? airFeed.weather.tempC : city.id === activeCity.id ? effectiveSnapshot.tempC : city.tempC;
            const aqiMeta = getAqiMeta(displayAqi);
            return (
              <button
                key={city.id}
                type="button"
                onClick={() => handleCityClick(city.id)}
                className={`w-full min-w-0 flex items-center justify-between gap-2 text-left py-2 px-2.5 rounded-[10px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isSelected
                    ? 'text-light-on-surface dark:text-dark-on-surface bg-light-surface-container dark:bg-dark-surface-container'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container/60 dark:hover:bg-dark-surface-container/60'
                }`}
              >
                <span className="font-label text-[13px] leading-[18px] font-semibold truncate min-w-0 flex-1">
                  {city.name}
                </span>
                <span
                  className={`font-label text-[11.5px] leading-[16px] font-medium tabular-nums whitespace-nowrap shrink-0 ${aqiMeta.textClass}`}
                >
                  AQI {displayAqi} · {formatTemp(displayTemp, tempUnit)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-light-surface dark:bg-dark-surface-container-low border-r border-light-outline-variant dark:border-dark-outline-variant p-5 flex-col justify-between sticky top-0 h-screen overflow-y-auto overflow-x-clip">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-light-surface dark:bg-dark-surface-container-low border-r border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col justify-between overflow-y-auto overflow-x-clip">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
