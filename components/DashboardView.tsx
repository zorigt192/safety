'use client';

import React, { useMemo, useState } from 'react';
import { Droplets, RefreshCw, Sun, Sunrise, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { WeatherIllustration } from '@/components/WeatherIllustration';
import {
  CITIES,
  formatTemp,
  formatWind,
  getAqiMeta,
  HourlyPoint,
} from '@/lib/weather-data';

function formatShortTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(11, 16);
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

export function DashboardView() {
  const {
    activeCity,
    selectCity,
    activeTheme,
    effectiveSnapshot,
    tempUnit,
    windUnit,
    setActiveNav,
    airFeed,
    refreshTimestamp,
  } = useWeather();

  const [chartMode, setChartMode] = useState<'temp' | 'aqi'>('temp');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [hoveredHistoryIdx, setHoveredHistoryIdx] = useState<number | null>(null);

  const aqiMeta = getAqiMeta(effectiveSnapshot.aqi);

  const chartPoints = useMemo(() => {
    return activeCity.hourly.slice(0, 10);
  }, [activeCity]);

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

  const mapPins = useMemo(() => {
    if (airFeed.stations.length > 0) {
      return airFeed.stations.slice(0, 8).map((s) => {
        const x = Math.min(92, Math.max(8, ((s.lon - 106.7) / 0.4) * 100));
        const y = Math.min(90, Math.max(10, ((48.0 - s.lat) / 0.2) * 100));
        return {
          id: String(s.uid),
          name: s.name,
          aqi: s.aqi,
          mapX: x,
          mapY: y,
          isLive: true,
        };
      });
    }
    const ids = ['bayankhoshuu', 'ulaanbaatar', 'zaisan', 'amgalan'];
    return ids
      .map((id) => CITIES.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({
        id: c.id,
        name: c.name,
        aqi: c.aqi,
        mapX: c.mapX,
        mapY: c.mapY,
        isLive: false,
      }));
  }, [airFeed.stations]);

  const hourlyRangeSummary = useMemo(() => {
    const temps = activeCity.hourly.map((h) => h.tempC);
    const aqis = activeCity.hourly.map((h) => h.aqi);
    return `${formatTemp(Math.min(...temps), tempUnit)} – ${formatTemp(Math.max(...temps), tempUnit)} · AQI ${Math.min(...aqis)}–${Math.max(...aqis)}`;
  }, [activeCity, tempUnit]);

  // 24h average AQI readings mini-chart geometry
  const historySeries = airFeed.history24h;
  const historyMaxAqi = useMemo(() => {
    if (historySeries.length === 0) return 200;
    return Math.max(150, ...historySeries.map((r) => r.avgAqi));
  }, [historySeries]);

  const inspectedHistory =
    hoveredHistoryIdx !== null && historySeries[hoveredHistoryIdx]
      ? historySeries[hoveredHistoryIdx]
      : historySeries[historySeries.length - 1] ?? null;

  return (
    <div className="p-4 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left/Center Primary Column (8 cols) */}
      <div className="lg:col-span-8 flex flex-col gap-6">
        {/* Large Current Weather & AQI Hero Card */}
        <section
          data-theme={activeTheme}
          className="atmosphere-card rounded-[24px] p-6 sm:p-8 text-on-primary flex items-center justify-between gap-6 sm:gap-8"
        >
          <div className="flex flex-col gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-dark-background/40 border border-on-primary/20 self-start">
              <span className={`w-2 h-2 rounded-full ${aqiMeta.dotClass}`} />
              <span className="font-label text-[12px] leading-[16px] font-medium text-on-primary tabular-nums">
                AQI {effectiveSnapshot.aqi} · {aqiMeta.shortStatus}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-4 sm:gap-6">
              <span className="hero-temp text-on-primary tabular-nums">
                {formatTemp(effectiveSnapshot.tempC, tempUnit)}
              </span>
              <div className="min-w-0">
                <p className="font-headline text-[20px] leading-[26px] font-semibold text-on-primary">
                  {effectiveSnapshot.cond}
                </p>
                <p className="font-body text-[14px] leading-[20px] text-on-primary/90 tabular-nums mt-0.5">
                  Мэдрэгдэх нь {formatTemp(effectiveSnapshot.feelsLikeC, tempUnit)} · Дээд:{' '}
                  {formatTemp(effectiveSnapshot.highC, tempUnit)}  Доод:{' '}
                  {formatTemp(effectiveSnapshot.lowC, tempUnit)}
                </p>
              </div>
            </div>
          </div>

          <div className="w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center shrink-0">
            <WeatherIllustration theme={activeTheme} className="w-20 h-20" />
          </div>
        </section>

        {/* Air Quality Breakdown Card */}
        <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Wind className={`w-5 h-5 shrink-0 ${aqiMeta.textClass}`} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-title text-[18px] leading-[24px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Агаарын чанар (AQI)
                  </h2>
                  {airFeed.source && (
                    <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      · {airFeed.stations.length} станц (
                      {airFeed.source === 'cache' ? '10 мин кэш' : 'WAQI шууд'})
                    </span>
                  )}
                </div>
                <p className="font-body text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {effectiveSnapshot.advice}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span className={`font-display text-[30px] leading-[34px] font-bold tabular-nums ${aqiMeta.textClass}`}>
                {effectiveSnapshot.aqi}
              </span>
              <p className={`font-label text-[12px] leading-[16px] font-medium ${aqiMeta.textClass}`}>
                {aqiMeta.level}
              </p>
            </div>
          </div>

          <div className="relative py-1">
            <div className="h-2.5 w-full rounded-full aqi-scale-bar" />
            <div
              className="absolute top-0.5 w-4 h-4 -ml-2 rounded-full bg-dark-on-surface border-2 border-dark-background transition-all duration-300"
              style={{ left: `${aqiMeta.markerPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                PM2.5
              </span>
              <p className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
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

          <div className="flex items-center justify-between font-label text-[12px] leading-[16px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            {[0, 2, 4, 7, 9].map((idx) => {
              const p = chartPoints[idx];
              if (!p) return null;
              return (
                <button
                  key={p.time}
                  type="button"
                  onClick={() => setHoveredIndex(idx)}
                  className={`transition-colors hover:text-light-on-surface dark:hover:text-dark-on-surface ${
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

      {/* Right Column: Ulaanbaatar AQI Map Preview + 24h Readings Mini-Chart + Weekly Forecast (4 cols) */}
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

          <div className="relative h-56 rounded-[14px] overflow-hidden bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant">
            <svg
              viewBox="0 0 320 220"
              className="w-full h-full"
              preserveAspectRatio="xMidYMid slice"
              aria-label="Улаанбаатарын агаарын чанарын зураг"
            >
              <rect width="320" height="220" fill="#080F20" />
              <path d="M-10 185 Q80 170 160 182 T330 175 L330 230 L-10 230 Z" fill="#102622" />
              <path
                d="M-10 155 C60 145, 130 162, 195 150 C255 138, 290 148, 330 140"
                stroke="#1B4D89"
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
              />
              <g stroke="#293E66" strokeWidth="2" fill="none">
                <path d="M10 105 L310 100" />
                <path d="M10 124 L310 120" />
                <path d="M158 25 L158 185" />
                <path d="M90 65 L230 65 L230 120 L90 120 Z" />
              </g>
              <circle cx="90" cy="60" r="38" fill="#EF4444" fillOpacity="0.28" />
              <circle cx="158" cy="100" r="42" fill="#F59E0B" fillOpacity="0.24" />
              <circle cx="170" cy="175" r="30" fill="#22C55E" fillOpacity="0.24" />
            </svg>

            <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-dark-surface-container/90 text-dark-on-surface font-label text-[12px] leading-[16px] font-medium border border-dark-outline-variant">
              {airFeed.stations.length > 0 ? 'WAQI · Шууд хэмжилт' : 'AQI · Шууд хэмжилт'}
            </div>

            {mapPins.map((pin) => {
              const pinMeta = getAqiMeta(pin.aqi);
              const isSelected = !pin.isLive && activeCity.id === pin.id;
              return (
                <button
                  key={`${pin.id}-${pin.name}`}
                  type="button"
                  onClick={() => {
                    if (pin.isLive) {
                      setActiveNav('radar');
                    } else {
                      selectCity(pin.id);
                    }
                  }}
                  title={`${pin.name} · AQI ${pin.aqi}`}
                  style={{ left: `${pin.mapX}%`, top: `${pin.mapY}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full font-label text-[12px] leading-[16px] font-semibold tabular-nums transition-transform hover:scale-110 ${pinMeta.badgeBgClass} ${pinMeta.badgeTextClass} ${
                    isSelected ? 'ring-2 ring-white shadow-lg scale-110' : ''
                  }`}
                >
                  {pin.aqi}
                </button>
              );
            })}
          </div>
        </section>

        {/* 24-Hour Average AQI History Mini-Chart (from Firestore readings) */}
        <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                24 цагийн дундаж AQI түүх
              </h2>
              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {inspectedHistory
                  ? `${formatShortTime(inspectedHistory.at)} · Дундаж ${inspectedHistory.avgAqi} (${inspectedHistory.level})`
                  : 'Firestore readings бичлэг'}
              </p>
            </div>
            <button
              type="button"
              onClick={refreshTimestamp}
              aria-label="Түүх шинэчлэх"
              className="p-1.5 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-primary dark:hover:text-rainy-accent hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${airFeed.loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {airFeed.loading ? (
            <div className="h-24 flex items-end gap-1.5 pt-2" aria-label="Ачаалж байна">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t bg-light-surface-container-high dark:bg-dark-surface-container-high animate-pulse"
                  style={{ height: `${30 + ((i * 17) % 55)}%` }}
                />
              ))}
            </div>
          ) : historySeries.length > 0 ? (
            <div className="flex flex-col gap-2">
              <div
                className="h-24 flex items-end gap-1 pt-2"
                onMouseLeave={() => setHoveredHistoryIdx(null)}
              >
                {historySeries.map((pt, idx) => {
                  const pct = Math.max(12, Math.round((pt.avgAqi / historyMaxAqi) * 100));
                  const barMeta = getAqiMeta(pt.avgAqi);
                  const isFocused = hoveredHistoryIdx === idx;
                  return (
                    <button
                      key={pt.at}
                      type="button"
                      onMouseEnter={() => setHoveredHistoryIdx(idx)}
                      onClick={() => setHoveredHistoryIdx(idx)}
                      title={`${formatShortTime(pt.at)} · AQI ${pt.avgAqi}`}
                      className="flex-1 h-full flex items-end group focus:outline-none"
                    >
                      <span
                        style={{ height: `${pct}%` }}
                        className={`w-full rounded-t transition-opacity ${barMeta.badgeBgClass} ${
                          isFocused ? 'opacity-100 ring-1 ring-white' : 'opacity-80 group-hover:opacity-100'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                <span>{formatShortTime(historySeries[0].at)}</span>
                <span>{historySeries.length} хэмжилт</span>
                <span>{formatShortTime(historySeries[historySeries.length - 1].at)}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container-low p-3.5 text-[12px] leading-[18px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {!airFeed.configured
                ? 'Сүүлийн 24 цагийн түүхийг харуулахын тулд сервер дээр WAQI_TOKEN нууц түлхүүрийг тохируулна уу.'
                : airFeed.error
                  ? airFeed.error
                  : 'Одоогоор 24 цагийн түүхийн бичлэг алга. Шинэчилж эхний хэмжилтийг хадгална уу.'}
            </div>
          )}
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

          <div className="flex flex-col gap-3">
            {activeCity.weekly.slice(0, 5).map((item, idx) => {
              const itemAqi = getAqiMeta(item.aqi);
              return (
                <button
                  key={item.day}
                  type="button"
                  onClick={() => setActiveNav('weekly')}
                  className="flex items-center justify-between gap-2 text-left hover:bg-light-surface-container/60 dark:hover:bg-dark-surface-container-high/50 rounded-lg px-1.5 py-1 -mx-1.5 transition-colors"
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
