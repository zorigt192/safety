'use client';

import React, { useMemo, useState } from 'react';
import { Bookmark, Check, Search, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { WeatherIllustration } from '@/components/WeatherIllustration';
import { MongoliaWeatherPanel } from '@/components/MongoliaWeatherPanel';
import { CITIES, formatTemp, formatWind, getAqiMeta } from '@/lib/weather-data';

type CityFilter = 'all' | 'saved' | 'district' | 'city';

export function CitiesView() {
  const {
    activeCity,
    selectCity,
    savedCityIds,
    toggleSavedCity,
    tempUnit,
    windUnit,
    setActiveNav,
  } = useWeather();

  const [filter, setFilter] = useState<CityFilter>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return CITIES.filter((c) => {
      if (filter === 'saved' && !savedCityIds.includes(c.id)) return false;
      if (filter === 'district' && c.category !== 'district') return false;
      if (filter === 'city' && c.category !== 'city') return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.districtNote.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [filter, search, savedCityIds]);

  return (
    <div className="p-4 sm:p-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            Хотууд ба дүүргүүд
          </h2>
          <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            Байршлуудын агаарын чанарыг харьцуулах болон хадгалсан жагсаалтад нэмэх
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-56">
            <Search className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Дүүрэг эсвэл хот шүүх..."
              aria-label="Дүүрэг эсвэл хот шүүх"
              className="w-full pl-9 pr-3 py-2 rounded-[10px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[14px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-[14px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {[
              { id: 'all' as CityFilter, label: 'Бүгд' },
              { id: 'saved' as CityFilter, label: 'Хадгалсан' },
              { id: 'district' as CityFilter, label: 'УБ дүүрэг' },
              { id: 'city' as CityFilter, label: 'Хот' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'bg-primary text-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-12 text-center flex flex-col items-center gap-3">
          <p className="text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            Тохирох хот, дүүрэг олдсонгүй
          </p>
          <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Хайлтын үг эсвэл шүүлтүүрээ өөрчлөөд дахин оролдоно уу.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearch('');
            }}
            className="mt-2 px-4 py-2 rounded-[10px] bg-primary text-on-primary text-[13px] font-semibold"
          >
            Бүгдийг харуулах
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((city) => {
            const aqiMeta = getAqiMeta(city.aqi);
            const isSaved = savedCityIds.includes(city.id);
            const isActive = activeCity.id === city.id;
            return (
              <article
                key={city.id}
                className={`rounded-[18px] bg-light-surface dark:bg-dark-surface-container border p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isActive
                    ? 'border-primary'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-headline text-[18px] leading-[24px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                        {city.name}
                      </h3>
                      {isActive && (
                        <span className="text-[11px] font-semibold text-primary dark:text-rainy-accent">
                          · Идэвхтэй
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 truncate">
                      {city.districtNote}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleSavedCity(city.id)}
                    aria-label={isSaved ? `${city.name} хадгалснаас хасах` : `${city.name} хадгалах`}
                    className={`p-2 rounded-[10px] border transition-colors shrink-0 ${
                      isSaved
                        ? 'bg-primary/10 border-primary/40 text-primary dark:text-rainy-accent'
                        : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    {isSaved ? <Check className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <WeatherIllustration theme={city.defaultTheme} className="w-11 h-11 shrink-0" />
                    <div>
                      <p className="font-headline text-[28px] leading-[32px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                        {formatTemp(city.tempC, tempUnit)}
                      </p>
                      <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {city.cond}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className={`text-[22px] leading-[26px] font-bold tabular-nums ${aqiMeta.textClass}`}>
                      AQI {city.aqi}
                    </p>
                    <p className={`text-[12px] font-medium ${aqiMeta.textClass}`}>
                      {aqiMeta.level}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  <span>PM2.5: {city.pm25} мкг/м³</span>
                  <span className="flex items-center gap-1">
                    <Wind className="w-3.5 h-3.5" />
                    {formatWind(city.windKmh, windUnit)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    selectCity(city.id);
                    setActiveNav('dashboard');
                  }}
                  className="w-full py-2 px-4 rounded-[10px] bg-light-surface-container dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface text-[13px] font-semibold hover:bg-primary hover:text-on-primary transition-colors"
                >
                  Самбарт харах
                </button>
              </article>
            );
          })}
        </div>
      )}

      <MongoliaWeatherPanel />
    </div>
  );
}
