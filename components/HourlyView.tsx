'use client';

import React, { useMemo, useState } from 'react';
import { CloudRain, Droplets, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { WeatherIllustration } from '@/components/WeatherIllustration';
import { formatTemp, formatWind, getAqiMeta } from '@/lib/weather-data';

type MetricTab = 'temp' | 'aqi' | 'wind';

export function HourlyView() {
  const { activeCity, effectiveHourly, tempUnit, windUnit } = useWeather();
  const [metricTab, setMetricTab] = useState<MetricTab>('temp');
  const [selectedIdx, setSelectedIdx] = useState<number>(0);

  const hourly = effectiveHourly;
  const selectedHour = hourly[selectedIdx] ?? hourly[0];
  const selectedAqiMeta = getAqiMeta(selectedHour.aqi);

  const chartData = useMemo(() => {
    const vals = hourly.map((h) =>
      metricTab === 'temp' ? h.tempC : metricTab === 'aqi' ? h.aqi : h.windKmh
    );
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(1, max - min);
    const width = 920;
    const padX = 28;
    const topY = 24;
    const bottomY = 128;

    const pts = hourly.map((h, i) => {
      const x = padX + (i / Math.max(1, hourly.length - 1)) * (width - padX * 2);
      const val = metricTab === 'temp' ? h.tempC : metricTab === 'aqi' ? h.aqi : h.windKmh;
      const y = bottomY - ((val - min) / span) * (bottomY - topY);
      return { x, y, h };
    });

    let line = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const midX = (p0.x + p1.x) / 2;
      line += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} 150 L ${pts[0].x.toFixed(1)} 150 Z`;
    return { pts, line, area };
  }, [hourly, metricTab]);

  const strokeColor =
    metricTab === 'temp' ? '#2563EB' : metricTab === 'aqi' ? '#F59E0B' : '#38BDF8';

  return (
    <div className="p-4 sm:p-8 flex flex-col gap-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            24 цагийн нарийвчилсан төлөв
          </h2>
          <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            {activeCity.name} · {activeCity.districtNote}
          </p>
        </div>

        <div
          className="flex items-center gap-1 p-1 rounded-[14px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
          role="tablist"
          aria-label="Цагийн үзүүлэлт сонгох"
        >
          {[
            { id: 'temp' as MetricTab, label: 'Температур' },
            { id: 'aqi' as MetricTab, label: 'AQI & PM2.5' },
            { id: 'wind' as MetricTab, label: 'Салхи' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={metricTab === tab.id}
              onClick={() => setMetricTab(tab.id)}
              className={`px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                metricTab === tab.id
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selected Hour Highlight Strip + Interactive Chart */}
      <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex items-center gap-4">
            <WeatherIllustration theme={selectedHour.theme} className="w-12 h-12 shrink-0" />
            <div>
              <p className="text-[13px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {selectedHour.time} · {selectedHour.condition}
              </p>
              <p className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatTemp(selectedHour.tempC, tempUnit)}{' '}
                <span className={`text-[15px] font-semibold ml-2 ${selectedAqiMeta.textClass}`}>
                  AQI {selectedHour.aqi} ({selectedAqiMeta.level})
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            <span className="flex items-center gap-1.5">
              <Wind className="w-4 h-4 text-primary dark:text-rainy-accent" />
              {formatWind(selectedHour.windKmh, windUnit)} · {selectedHour.windDir}
            </span>
            <span className="flex items-center gap-1.5">
              <Droplets className="w-4 h-4 text-primary dark:text-rainy-accent" />
              Чийгшил {selectedHour.humid}%
            </span>
            <span className="flex items-center gap-1.5">
              <CloudRain className="w-4 h-4 text-rainy-accent" />
              Тунадас {selectedHour.precipPct}%
            </span>
          </div>
        </div>

        <svg viewBox="0 0 920 160" className="w-full h-40 overflow-visible" aria-label="24 цагийн график">
          <defs>
            <linearGradient id="hourlyAreaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={chartData.area} fill="url(#hourlyAreaFill)" />
          <path d={chartData.line} stroke={strokeColor} strokeWidth="3" strokeLinecap="round" fill="none" />
          {chartData.pts.map((pt, i) => {
            const isSel = i === selectedIdx;
            return (
              <g
                key={pt.h.time}
                className="cursor-pointer"
                onClick={() => setSelectedIdx(i)}
                onMouseEnter={() => setSelectedIdx(i)}
              >
                <circle cx={pt.x} cy={pt.y} r="16" fill="transparent" />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSel ? 6 : 4}
                  fill={isSel ? '#F8FAFC' : strokeColor}
                  stroke={strokeColor}
                  strokeWidth={isSel ? 3 : 0}
                />
                <text
                  x={pt.x}
                  y={152}
                  textAnchor="middle"
                  className="fill-current text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  {pt.h.time}
                </text>
              </g>
            );
          })}
        </svg>
      </section>

      {/* Hourly Breakdown Data Table */}
      <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface-container/60 dark:bg-dark-surface-container-low">
                <th className="py-3 px-4">Цаг</th>
                <th className="py-3 px-4">Төлөв</th>
                <th className="py-3 px-4 text-right">Темп</th>
                <th className="py-3 px-4 text-right">AQI</th>
                <th className="py-3 px-4 text-right">PM2.5</th>
                <th className="py-3 px-4 text-right">Салхи</th>
                <th className="py-3 px-4 text-right">Тунадас</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60 text-[14px]">
              {hourly.map((row, idx) => {
                const rowAqi = getAqiMeta(row.aqi);
                const isSelected = idx === selectedIdx;
                return (
                  <tr
                    key={row.time}
                    onClick={() => setSelectedIdx(idx)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-primary/10 dark:bg-primary/15'
                        : 'hover:bg-light-surface-container/50 dark:hover:bg-dark-surface-container-high/40'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {row.time}
                    </td>
                    <td className="py-2.5 px-4 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {row.condition}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-light-on-surface dark:text-dark-on-surface">
                      {formatTemp(row.tempC, tempUnit)}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-semibold tabular-nums ${rowAqi.textClass}`}>
                      {row.aqi} · {rowAqi.shortStatus}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {row.pm25} мкг/м³
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {formatWind(row.windKmh, windUnit)} ({row.windDir})
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {row.precipPct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
