'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Droplets, Info, Sun, Sunrise, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { WeatherIllustration } from '@/components/WeatherIllustration';
import { PartnerAdCard } from '@/components/PartnerAdCard';
import type { UbLeafletStation } from '@/components/UlaanbaatarLeafletMap';
import {
  CITIES,
  formatTemp,
  formatUbUpdatedMeta,
  formatWind,
  getAqiAdLevel,
  getAqiMeta,
  HourlyPoint,
} from '@/lib/weather-data';

const UlaanbaatarLeafletMap = dynamic(
  () => import('@/components/UlaanbaatarLeafletMap'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-dark-surface text-[12px] text-dark-on-surface-variant">
        Газрын зураг ачаалж байна...
      </div>
    ),
  }
);

const AQI_GUIDE_ROWS = [
  { range: '0–50', label: 'Сайн', tip: 'Цэвэр, гадаа чөлөөтэй', color: '#00E400', min: 0, max: 50 },
  { range: '51–100', label: 'Дунд', tip: 'Хэвийн', color: '#FFDE33', min: 51, max: 100 },
  { range: '101–150', label: 'Бохирдолтой', tip: 'Хүүхэд, ахмад хүн болгоомжил', color: '#FF7E00', min: 101, max: 150 },
  { range: '151–200', label: 'Муу', tip: 'Гарахдаа KN95 маск зүү', color: '#FF0000', min: 151, max: 200 },
  { range: '201–300', label: 'Маш муу', tip: 'N95 маск зүү, цонхоо хаа', color: '#8F3F97', min: 201, max: 300 },
  { range: '301+', label: 'Аюултай', tip: 'Гэртээ бай, гадаа бүү гар', color: '#7E0023', min: 301, max: Infinity },
];

export function DashboardView() {
  const {
    activeCity,
    selectCity,
    activeTheme,
    isThemeOverride,
    effectiveSnapshot,
    effectiveHourly,
    effectiveWeekly,
    tempUnit,
    windUnit,
    setActiveNav,
    airFeed,
  } = useWeather();

  const [chartMode, setChartMode] = useState<'temp' | 'aqi'>('temp');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedMapStationId, setSelectedMapStationId] = useState<string | null>(null);
  const [mapFocusTrigger, setMapFocusTrigger] = useState<number>(0);
  const [showAqiGuide, setShowAqiGuide] = useState<boolean>(false);

  const aqiMeta = getAqiMeta(effectiveSnapshot.aqi);
  const currentAdLevel =
    activeCity.id === 'ulaanbaatar' && !isThemeOverride && airFeed.level
      ? airFeed.level
      : getAqiAdLevel(effectiveSnapshot.aqi);

  // Use the full 24h series so chart curve and summary range always match
  const chartPoints = effectiveHourly;

  const { minVal, maxVal, svgPath, areaPath, coords } = useMemo(() => {
    const values = chartPoints.map((p) => (chartMode === 'temp' ? p.tempC : p.aqi));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1, max - min);

    const width = 640;
    const padX = 20;
    const topY = 22;
    const bottomY = 92;

    const mapped = chartPoints.map((p, i) => {
      const x = padX + (i / Math.max(1, chartPoints.length - 1)) * (width - padX * 2);
      const val = chartMode === 'temp' ? p.tempC : p.aqi;
      const norm = (val - min) / span;
      const y = bottomY - norm * (bottomY - topY);
      return { x, y, point: p };
    });

    let d = `M ${mapped[0].x.toFixed(1)} ${mapped[0].y.toFixed(1)}`;
    for (let i = 0; i < mapped.length - 1; i++) {
      const p0 = mapped[i];
      const p1 = mapped[i + 1];
      const midX = (p0.x + p1.x) / 2;
      d += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }

    const area = `${d} L ${mapped[mapped.length - 1].x.toFixed(1)} 112 L ${mapped[0].x.toFixed(1)} 112 Z`;

    return {
      minVal: min,
      maxVal: max,
      svgPath: d,
      areaPath: area,
      coords: mapped,
    };
  }, [chartPoints, chartMode]);

  const inspectedPoint: { x: number; y: number; point: HourlyPoint } | null =
    hoveredIndex !== null && coords[hoveredIndex] ? coords[hoveredIndex] : null;

  const leafletStations = useMemo<UbLeafletStation[]>(() => {
    if (airFeed.stations.length > 0) {
      return airFeed.stations
        .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon))
        .slice(0, 12)
        .map((s) => ({
          id: `waqi-${s.uid}`,
          name: s.name,
          subtitle: 'WAQI шууд хэмжилт',
          aqi: s.aqi,
          level: s.level,
          updatedAt: formatUbUpdatedMeta(s.time || airFeed.updatedAt, false).dateTimeLabel,
          lat: s.lat,
          lon: s.lon,
          labelText: String(s.aqi),
          isTempLayer: false,
        }));
    }

    const districtIds = [
      'ulaanbaatar',
      'bayankhoshuu',
      'zaisan',
      'tolgoit',
      'amgalan',
      'yarmag',
      'sharkhad',
    ];
    return districtIds
      .map((id) => CITIES.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({
        id: c.id,
        name: c.name,
        subtitle: c.districtNote,
        aqi: c.id === activeCity.id ? effectiveSnapshot.aqi : c.aqi,
        level: getAqiMeta(c.id === activeCity.id ? effectiveSnapshot.aqi : c.aqi).level,
        updatedAt: formatUbUpdatedMeta(airFeed.updatedAt, false).dateTimeLabel,
        lat: c.lat,
        lon: c.lon,
        labelText: String(c.id === activeCity.id ? effectiveSnapshot.aqi : c.aqi),
        isTempLayer: false,
      }));
  }, [airFeed.stations, airFeed.updatedAt, activeCity.id, effectiveSnapshot.aqi]);

  const hourlyRangeSummary = useMemo(() => {
    const temps = chartPoints.map((h) => h.tempC);
    const aqis = chartPoints.map((h) => h.aqi);
    return `${formatTemp(Math.min(...temps), tempUnit)} – ${formatTemp(Math.max(...temps), tempUnit)} · AQI ${Math.min(...aqis)}–${Math.max(...aqis)}`;
  }, [chartPoints, tempUnit]);

  return (
    <div className="p-4 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left/Center Primary Column (8 cols) */}
      <div className="lg:col-span-8 flex flex-col gap-6">
        {/* Large Current Weather & AQI Hero Card */}
        <section
          data-theme={activeTheme}
          className="atmosphere-card rounded-[24px] p-5 sm:p-8 text-on-primary flex items-center justify-between gap-4 sm:gap-8"
        >
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-dark-background/40 border border-on-primary/20 self-start max-w-full">
              <span className={`w-2 h-2 rounded-full shrink-0 ${aqiMeta.dotClass}`} />
              <span className="font-label text-[12px] leading-[16px] font-medium text-on-primary tabular-nums truncate">
                AQI {effectiveSnapshot.aqi} · {aqiMeta.shortStatus}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:gap-6">
              <span className="hero-temp text-on-primary tabular-nums">
                {formatTemp(effectiveSnapshot.tempC, tempUnit)}
              </span>
              <div className="min-w-0">
                <p className="font-headline text-[19px] sm:text-[20px] leading-[26px] font-semibold text-on-primary">
                  {effectiveSnapshot.cond}
                </p>
                <p className="font-body text-[13px] sm:text-[14px] leading-[20px] text-on-primary/90 tabular-nums mt-0.5">
                  Мэдрэгдэх {formatTemp(effectiveSnapshot.feelsLikeC, tempUnit)} · Дээд:{' '}
                  {formatTemp(effectiveSnapshot.highC, tempUnit)} · Доод:{' '}
                  {formatTemp(effectiveSnapshot.lowC, tempUnit)}
                </p>
              </div>
            </div>
          </div>

          <div className="w-16 h-16 sm:w-24 sm:h-24 flex items-center justify-center shrink-0">
            <WeatherIllustration theme={activeTheme} className="w-16 h-16 sm:w-20 sm:h-20" />
          </div>
        </section>

        {/* Air Quality Breakdown Card */}
        <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <Wind className={`w-5 h-5 mt-0.5 shrink-0 ${aqiMeta.textClass}`} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <h2 className="font-title text-[18px] leading-[24px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Агаарын чанар
                  </h2>
                  {airFeed.stations.length > 0 && (
                    <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      · {airFeed.stations.length} станц
                    </span>
                  )}
                </div>
                <p className="font-body text-[14px] leading-[20px] text-light-on-surface dark:text-dark-on-surface mt-1">
                  {aqiMeta.simpleSummary}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span className={`font-display text-[32px] leading-[36px] font-bold tabular-nums ${aqiMeta.textClass}`}>
                {effectiveSnapshot.aqi}
              </span>
              <p className={`font-label text-[12px] leading-[16px] font-semibold ${aqiMeta.textClass}`}>
                {aqiMeta.shortStatus} · {aqiMeta.rangeLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="relative py-1">
              <div className="h-2.5 w-full rounded-full aqi-scale-bar" />
              <div
                className="absolute top-0.5 w-4 h-4 -ml-2 rounded-full bg-dark-on-surface border-2 border-dark-background transition-all duration-300"
                style={{ left: `${aqiMeta.markerPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              <span>0 Сайн</span>
              <span>100 Дунд</span>
              <span>150 Муу</span>
              <span>300+ Аюултай</span>
            </div>

            <button
              type="button"
              onClick={() => setShowAqiGuide((prev) => !prev)}
              aria-expanded={showAqiGuide}
              className="mt-1 inline-flex items-center gap-1.5 self-start text-[12px] font-medium text-primary dark:text-rainy-accent hover:underline"
            >
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>{showAqiGuide ? 'AQI тайлбар нуух' : 'AQI гэж юу вэ?'}</span>
            </button>

            {showAqiGuide && (
              <div className="mt-1 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-3.5 flex flex-col gap-2.5">
                <p className="text-[12.5px] leading-[18px] text-light-on-surface dark:text-dark-on-surface">
                  <strong>AQI</strong> нь агаар хэр цэвэр эсвэл бохир байгааг нэг тоогоор харуулдаг. Тоо бага бол цэвэр, их бол бохир.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {AQI_GUIDE_ROWS.map((row) => {
                    const isCurrent =
                      effectiveSnapshot.aqi >= row.min && effectiveSnapshot.aqi <= row.max;
                    return (
                      <div
                        key={row.range}
                        className={`flex items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-[12px] ${
                          isCurrent
                            ? 'bg-primary/15 border border-primary/40 text-light-on-surface dark:text-dark-on-surface font-semibold'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="tabular-nums whitespace-nowrap font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {row.range}
                        </span>
                        <span className="truncate">
                          {row.label} — {row.tip}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant block">
                PM2.5
              </span>
              <p className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                {effectiveSnapshot.isPm25Estimated ? '~' : ''}
                {effectiveSnapshot.pm25} мкг/м³
              </p>
            </div>

            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                PM10
              </span>
              <p className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                {effectiveSnapshot.pm10} мкг/м³
              </p>
            </div>

            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                NO₂
              </span>
              <p className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                {effectiveSnapshot.no2} ppb
              </p>
            </div>

            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                O₃ (Озон)
              </span>
              <p className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                {effectiveSnapshot.o3} ppb
              </p>
            </div>
          </div>

          {/* Cleanest 3 / Dirtiest 3 Stations from /api/air */}
          {(airFeed.cleanest3.length > 0 || airFeed.dirtiest3.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
              <div>
                <p className="text-[12px] font-medium text-success mb-2">
                  Хамгийн цэвэр 3 станц
                </p>
                <div className="flex flex-col gap-1.5">
                  {airFeed.cleanest3.map((s) => (
                    <div
                      key={`clean-${s.uid}-${s.name}`}
                      className="flex items-center justify-between gap-2 text-[13px]"
                    >
                      <span className="text-light-on-surface dark:text-dark-on-surface truncate">
                        {s.name}
                      </span>
                      <span className="font-semibold text-success tabular-nums shrink-0">
                        AQI {s.aqi}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[12px] font-medium text-danger mb-2">
                  Хамгийн бохир 3 станц
                </p>
                <div className="flex flex-col gap-1.5">
                  {airFeed.dirtiest3.map((s) => (
                    <div
                      key={`dirty-${s.uid}-${s.name}`}
                      className="flex items-center justify-between gap-2 text-[13px]"
                    >
                      <span className="text-light-on-surface dark:text-dark-on-surface truncate">
                        {s.name}
                      </span>
                      <span className="font-semibold text-danger tabular-nums shrink-0">
                        AQI {s.aqi}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Partner Ad Card matched to current AQI level */}
        <PartnerAdCard currentLevel={currentAdLevel} />

        {/* Hourly Forecast Chart */}
        <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-title text-[18px] leading-[24px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                24 цагийн температур ба AQI
              </h2>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => setChartMode('temp')}
                  className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                    chartMode === 'temp'
                      ? 'bg-primary text-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  Темп
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('aqi')}
                  className={`px-2.5 py-1 rounded-md text-[12px] font-medium transition-colors ${
                    chartMode === 'aqi'
                      ? 'bg-primary text-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  AQI
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-label text-[12px] leading-[16px] font-medium text-primary dark:text-rainy-accent tabular-nums">
                {inspectedPoint
                  ? `${inspectedPoint.point.time} · ${formatTemp(inspectedPoint.point.tempC, tempUnit)} · AQI ${inspectedPoint.point.aqi}`
                  : hourlyRangeSummary}
              </span>
              <button
                type="button"
                onClick={() => setActiveNav('hourly')}
                className="font-label text-[12px] leading-[16px] font-medium text-primary dark:text-rainy-accent hover:underline"
              >
                Дэлгэрүүлэх
              </button>
            </div>
          </div>

          <div className="relative">
            <svg
              viewBox="0 0 640 120"
              className="w-full h-32 overflow-visible"
              aria-label="24 цагийн температур ба AQI муруй"
              onMouseLeave={() => setHoveredIndex(null)}
            >
              <defs>
                <linearGradient id="deskTempFill" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={chartMode === 'temp' ? '#2563EB' : '#F59E0B'}
                    stopOpacity="0.35"
                  />
                  <stop
                    offset="100%"
                    stopColor={chartMode === 'temp' ? '#2563EB' : '#F59E0B'}
                    stopOpacity="0"
                  />
                </linearGradient>
              </defs>

              <path d={areaPath} fill="url(#deskTempFill)" />
              <path
                d={svgPath}
                stroke={chartMode === 'temp' ? '#2563EB' : '#F59E0B'}
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />

              {coords.map((item, idx) => {
                const dotColor =
                  item.point.aqi > 150
                    ? '#EF4444'
                    : item.point.aqi > 100
                      ? '#F59E0B'
                      : item.point.aqi > 50
                        ? '#38BDF8'
                        : '#22C55E';
                const isActive = hoveredIndex === idx || (hoveredIndex === null && idx === 0);

                return (
                  <g
                    key={item.point.time}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIndex(idx)}
                    onClick={() => setHoveredIndex(idx)}
                  >
                    <circle cx={item.x} cy={item.y} r="14" fill="transparent" />
                    <circle
                      cx={item.x}
                      cy={item.y}
                      r={isActive ? 5.5 : 4}
                      fill={isActive ? '#F8FAFC' : dotColor}
                      stroke={isActive ? (chartMode === 'temp' ? '#2563EB' : '#F59E0B') : 'none'}
                      strokeWidth={isActive ? 2.5 : 0}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex items-center justify-between gap-2 font-label text-[11.5px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums overflow-x-auto">
            {[0, 3, 6, 9, 11].map((idx) => {
              const p = chartPoints[idx];
              if (!p) return null;
              return (
                <button
                  key={`${p.time}-${idx}`}
                  type="button"
                  onClick={() => setHoveredIndex(idx)}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-light-on-surface dark:hover:text-dark-on-surface ${
                    hoveredIndex === idx ? 'text-primary dark:text-rainy-accent font-semibold' : ''
                  }`}
                >
                  {p.time} (
                  {chartMode === 'temp'
                    ? formatTemp(p.tempC, tempUnit)
                    : `AQI ${p.aqi}`}
                  )
                </button>
              );
            })}
          </div>
          <span className="sr-only">
            Муруйн хязгаар {minVal} - {maxVal}
          </span>
        </section>

        {/* Weather Details Widgets (4-col) */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-stretch">
          <div className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col justify-between gap-2 h-full">
            <div className="flex items-center justify-between">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                САЛХИ
              </span>
              <Wind className="w-4 h-4 text-primary dark:text-rainy-accent" />
            </div>
            <p className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatWind(effectiveSnapshot.windKmh, windUnit)}
            </p>
          </div>

          <div className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col justify-between gap-2 h-full">
            <div className="flex items-center justify-between">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                ЧИЙГШИЛ
              </span>
              <Droplets className="w-4 h-4 text-primary dark:text-rainy-accent" />
            </div>
            <p className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {effectiveSnapshot.humid}%
            </p>
          </div>

          <div className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col justify-between gap-2 h-full">
            <div className="flex items-center justify-between">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                UV ИНДЕКС
              </span>
              <Sun className="w-4 h-4 text-warning" />
            </div>
            <p className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {effectiveSnapshot.uv}
            </p>
          </div>

          <div className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col justify-between gap-2 h-full">
            <div className="flex items-center justify-between">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                НАР МАНДАХ
              </span>
              <Sunrise className="w-4 h-4 text-sunny-accent" />
            </div>
            <p className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {effectiveSnapshot.sunrise}
            </p>
          </div>
        </section>
      </div>

      {/* Right Column: Ulaanbaatar AQI Map Preview + Weekly Forecast (4 cols) */}
      <div className="lg:col-span-4 flex flex-col gap-6">
        {/* Ulaanbaatar AQI Map Preview */}
        <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface">
              Агаарын чанарын зураг
            </h2>
            <button
              type="button"
              onClick={() => setActiveNav('radar')}
              className="font-label text-[12px] leading-[16px] font-medium text-primary dark:text-rainy-accent hover:underline"
            >
              Дэлгэрүүлэх
            </button>
          </div>

          <div className="relative h-72 rounded-[14px] overflow-hidden bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant">
            <UlaanbaatarLeafletMap
              stations={leafletStations}
              selectedId={selectedMapStationId ?? (airFeed.stations.length === 0 ? activeCity.id : null)}
              focusTrigger={mapFocusTrigger}
              variant="dark"
              showLabels={true}
              showLegend={true}
              initialZoom={11}
              onSelectStation={(id) => {
                setSelectedMapStationId(id);
                setMapFocusTrigger((prev) => prev + 1);
                if (!id.startsWith('waqi-')) {
                  selectCity(id);
                }
              }}
            />

            <div className="pointer-events-none absolute top-2.5 right-2.5 z-[400] px-2.5 py-1 rounded-full bg-dark-surface-container/90 backdrop-blur-xs text-dark-on-surface font-label text-[11px] leading-[16px] font-medium border border-dark-outline-variant">
              {airFeed.stations.length > 0
                ? `WAQI · ${airFeed.stations.length} станц`
                : 'Дүүргийн тооцоолсон AQI'}
            </div>
          </div>
        </section>

        {/* Weekly Forecast Section */}
        <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface">
              7 хоногийн төлөв
            </h2>
            <button
              type="button"
              onClick={() => setActiveNav('weekly')}
              className="font-label text-[12px] leading-[16px] font-medium text-primary dark:text-rainy-accent hover:underline"
            >
              Дэлгэрэнгүй
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            {effectiveWeekly.slice(0, 5).map((item, idx) => {
              const itemAqi = getAqiMeta(item.aqi);
              return (
                <button
                  key={item.day}
                  type="button"
                  onClick={() => setActiveNav('weekly')}
                  className="flex items-center justify-between gap-2 text-left hover:bg-light-surface-container/60 dark:hover:bg-dark-surface-container-high/50 rounded-lg px-1.5 py-1 transition-colors"
                >
                  <span
                    className={`w-20 text-[14px] leading-[18px] ${
                      idx === 0
                        ? 'font-semibold text-primary dark:text-rainy-accent'
                        : 'text-light-on-surface dark:text-dark-on-surface'
                    }`}
                  >
                    {item.day}
                  </span>
                  <span className={`font-label text-[12px] leading-[16px] font-medium w-14 tabular-nums ${itemAqi.textClass}`}>
                    AQI {item.aqi}
                  </span>
                  <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums w-9 text-right">
                    {formatTemp(item.lowC, tempUnit)}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high overflow-hidden">
                    <div className={`h-full ${item.barWidthClass} rounded-full temp-range-bar`} />
                  </div>
                  <span className="font-label text-[14px] leading-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums w-9 text-right">
                    {formatTemp(item.highC, tempUnit)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
