'use client';

import React, { useState } from 'react';
import { CloudRain, Droplets, Sunrise, Sunset, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { WeatherIllustration } from '@/components/WeatherIllustration';
import { formatTemp, formatWind, getAqiMeta } from '@/lib/weather-data';

export function WeeklyView() {
  const { activeCity, effectiveWeekly, tempUnit, windUnit } = useWeather();
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);

  const weekly = effectiveWeekly;
  const activeDay = weekly[selectedDayIdx] ?? weekly[0];
  const activeAqi = getAqiMeta(activeDay.aqi);

  return (
    <div className="p-4 sm:p-8 flex flex-col gap-6">
      <div>
        <h2 className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface">
          7 хоногийн цаг агаар ба AQI төлөв
        </h2>
        <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
          {activeCity.name} · Ирэх долоо хоногийн агаарын чанар болон дулааны хэлбэлзэл
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 7-Day Selector List */}
        <section className="lg:col-span-7 rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 overflow-hidden">
          {weekly.map((day, idx) => {
            const aqiMeta = getAqiMeta(day.aqi);
            const isSelected = idx === selectedDayIdx;
            return (
              <button
                key={day.day}
                type="button"
                onClick={() => setSelectedDayIdx(idx)}
                className={`w-full px-5 py-4 flex items-center justify-between gap-3 text-left transition-colors ${
                  isSelected
                    ? 'bg-primary/10 dark:bg-primary/15'
                    : 'hover:bg-light-surface-container/60 dark:hover:bg-dark-surface-container-high/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-[130px]">
                  <WeatherIllustration theme={day.theme} className="w-8 h-8 shrink-0" />
                  <div>
                    <p
                      className={`text-[14px] font-semibold ${
                        idx === 0
                          ? 'text-primary dark:text-rainy-accent'
                          : 'text-light-on-surface dark:text-dark-on-surface'
                      }`}
                    >
                      {day.day}
                    </p>
                    <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {day.dateLabel}
                    </p>
                  </div>
                </div>

                <span className={`text-[12px] font-semibold tabular-nums w-24 ${aqiMeta.textClass}`}>
                  AQI {day.aqi} · {aqiMeta.shortStatus}
                </span>

                <div className="hidden sm:flex items-center gap-2 flex-1 max-w-[200px]">
                  <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums w-8 text-right">
                    {formatTemp(day.lowC, tempUnit)}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                    <div className={`h-full ${day.barWidthClass} rounded-full temp-range-bar`} />
                  </div>
                  <span className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums w-8 text-right">
                    {formatTemp(day.highC, tempUnit)}
                  </span>
                </div>

                <div className="sm:hidden text-right tabular-nums text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                  {formatTemp(day.lowC, tempUnit)} / {formatTemp(day.highC, tempUnit)}
                </div>
              </button>
            );
          })}
        </section>

        {/* Selected Day Deep-Dive Panel */}
        <section className="lg:col-span-5 rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {activeDay.day} · {activeDay.dateLabel}
              </p>
              <h3 className="font-headline text-[22px] leading-[28px] font-semibold text-light-on-surface dark:text-dark-on-surface mt-0.5">
                {activeDay.condition}
              </h3>
            </div>
            <WeatherIllustration theme={activeDay.theme} className="w-14 h-14 shrink-0" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                ӨДРИЙН ДЭЭД / ДООД
              </span>
              <p className="text-[20px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-1">
                {formatTemp(activeDay.highC, tempUnit)} / {formatTemp(activeDay.lowC, tempUnit)}
              </p>
            </div>
            <div className="p-3.5 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                ТӨЛӨВЛӨГӨӨТ AQI
              </span>
              <p className={`text-[20px] font-semibold tabular-nums mt-1 ${activeAqi.textClass}`}>
                {activeDay.aqi} · {activeAqi.level}
              </p>
            </div>
          </div>

          <p className="text-[14px] leading-[22px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {activeDay.summary}
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-[13px]">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Wind className="w-4 h-4 text-primary dark:text-rainy-accent" />
                Салхи
              </span>
              <span className="font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                {formatWind(activeDay.windKmh, windUnit)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <CloudRain className="w-4 h-4 text-rainy-accent" />
                Тунадас
              </span>
              <span className="font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                {activeDay.precipPct}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Droplets className="w-4 h-4 text-primary dark:text-rainy-accent" />
                Чийгшил
              </span>
              <span className="font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                {activeDay.humid}%
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Sunrise className="w-4 h-4 text-sunny-accent" />
                Нар мандах
              </span>
              <span className="font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                {activeDay.sunrise}
              </span>
            </div>
            <div className="flex items-center justify-between col-span-2">
              <span className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Sunset className="w-4 h-4 text-warning" />
                Нар жаргах
              </span>
              <span className="font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                {activeDay.sunset}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
