'use client';

import React, { useMemo, useState } from 'react';
import { MapPin, Navigation, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { CITIES, formatTemp, formatWind, getAqiMeta } from '@/lib/weather-data';

type MapLayer = 'aqi' | 'pm25' | 'temp';

interface MapStationItem {
  id: string;
  name: string;
  subtitle: string;
  aqi: number;
  level: string;
  pm25: number | null;
  tempC: number | null;
  windKmh: number | null;
  elevationM: number | null;
  advice: string;
  mapX: number;
  mapY: number;
  isLiveWaqi: boolean;
}

export function RadarView() {
  const { activeCity, selectCity, tempUnit, windUnit, setActiveNav, airFeed } = useWeather();
  const [layer, setLayer] = useState<MapLayer>('aqi');
  const [inspectedId, setInspectedId] = useState<string>(activeCity.id);

  const mapStations = useMemo<MapStationItem[]>(() => {
    if (airFeed.stations.length > 0 && layer === 'aqi') {
      return airFeed.stations.map((s) => ({
        id: `waqi-${s.uid}`,
        name: s.name,
        subtitle: `WAQI станц · ${s.lat.toFixed(3)}, ${s.lon.toFixed(3)}`,
        aqi: s.aqi,
        level: s.level,
        pm25: null,
        tempC: null,
        windKmh: null,
        elevationM: null,
        advice:
          s.aqi > 150
            ? 'Гадаа удаан бүү гар, N95 амны хаалт зүүхийг зөвлөж байна.'
            : s.aqi > 100
              ? 'Мэдрэг бүлгийн хүмүүс гадуур явах хугацаагаа багасгана уу.'
              : 'Агаарын чанар харьцангуй хэвийн байна.',
        mapX: Math.min(92, Math.max(8, ((s.lon - 106.7) / 0.4) * 100)),
        mapY: Math.min(90, Math.max(10, ((48.0 - s.lat) / 0.2) * 100)),
        isLiveWaqi: true,
      }));
    }

    return CITIES.map((c) => ({
      id: c.id,
      name: c.name,
      subtitle: c.districtNote,
      aqi: c.aqi,
      level: getAqiMeta(c.aqi).level,
      pm25: c.pm25,
      tempC: c.tempC,
      windKmh: c.windKmh,
      elevationM: c.elevationM,
      advice: c.advice,
      mapX: c.mapX,
      mapY: c.mapY,
      isLiveWaqi: false,
    }));
  }, [airFeed.stations, layer]);

  const inspectedStation =
    mapStations.find((s) => s.id === inspectedId) ?? mapStations[0];
  const inspectedAqi = getAqiMeta(inspectedStation.aqi);

  return (
    <div className="p-4 sm:p-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            Агаарын чанарын хяналтын газрын зураг
          </h2>
          <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            {airFeed.stations.length > 0
              ? `Улаанбаатарын сав газар дахь ${airFeed.stations.length} WAQI станцын шууд хэмжилт`
              : 'Улаанбаатарын сав газар болон бүс нутгийн станцуудын шууд хэмжилт'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-[14px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          {[
            { id: 'aqi' as MapLayer, label: 'AQI Индекс' },
            { id: 'pm25' as MapLayer, label: 'PM2.5' },
            { id: 'temp' as MapLayer, label: 'Температур' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setLayer(tab.id)}
              className={`px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                layer === tab.id
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Map Canvas */}
        <section className="lg:col-span-8 rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4">
          <div className="relative h-[440px] rounded-[14px] overflow-hidden bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant">
            <svg
              viewBox="0 0 800 440"
              className="w-full h-full"
              preserveAspectRatio="xMidYMid slice"
              aria-label="Монгол болон Улаанбаатарын агаарын чанарын интерактив газрын зураг"
            >
              <rect width="800" height="440" fill="#080F20" />

              <g stroke="#142039" strokeWidth="1">
                <line x1="0" y1="110" x2="800" y2="110" />
                <line x1="0" y1="220" x2="800" y2="220" />
                <line x1="0" y1="330" x2="800" y2="330" />
                <line x1="200" y1="0" x2="200" y2="440" />
                <line x1="400" y1="0" x2="400" y2="440" />
                <line x1="600" y1="0" x2="600" y2="440" />
              </g>

              <path d="M-10 360 Q180 325 380 350 T810 335 L810 450 L-10 450 Z" fill="#102622" />
              <path d="M-10 0 L810 0 L810 75 Q600 95 400 72 T-10 85 Z" fill="#0D1830" />

              <path
                d="M-10 305 C140 285, 310 320, 470 295 C610 272, 710 292, 810 278"
                stroke="#1B4D89"
                strokeWidth="12"
                strokeLinecap="round"
                fill="none"
              />

              <g stroke="#293E66" strokeWidth="2.5" fill="none">
                <path d="M40 205 L760 198" />
                <path d="M40 238 L760 232" />
                <path d="M392 65 L392 380" />
                <path d="M220 130 L580 130 L580 235 L220 235 Z" />
              </g>

              <circle cx="224" cy="123" r="88" fill="#EF4444" fillOpacity="0.22" />
              <circle cx="592" cy="128" r="76" fill="#EF4444" fillOpacity="0.18" />
              <circle cx="392" cy="202" r="95" fill="#F59E0B" fillOpacity="0.20" />
              <circle cx="656" cy="215" r="72" fill="#F59E0B" fillOpacity="0.18" />
              <circle cx="424" cy="348" r="68" fill="#22C55E" fillOpacity="0.20" />
              <circle cx="232" cy="321" r="62" fill="#38BDF8" fillOpacity="0.18" />
            </svg>

            <div className="absolute top-3 left-3 px-3 py-1.5 rounded-full bg-dark-surface-container/90 border border-dark-outline-variant text-dark-on-surface text-[12px] font-medium">
              {layer === 'aqi'
                ? airFeed.stations.length > 0
                  ? 'WAQI Станцууд · Шууд хэмжилт'
                  : 'AQI Индекс · Шууд хэмжилт'
                : layer === 'pm25'
                  ? 'PM2.5 Концентраци (мкг/м³)'
                  : 'Агаарын температур'}
            </div>

            {mapStations.map((station) => {
              const aqiMeta = getAqiMeta(station.aqi);
              const isSelected = inspectedStation.id === station.id;
              const label =
                layer === 'aqi'
                  ? `${station.aqi}`
                  : layer === 'pm25'
                    ? `${Math.round(station.pm25 ?? 0)}`
                    : formatTemp(station.tempC ?? -8, tempUnit);

              return (
                <button
                  key={station.id}
                  type="button"
                  onClick={() => setInspectedId(station.id)}
                  style={{ left: `${station.mapX}%`, top: `${station.mapY}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 group flex flex-col items-center gap-1 focus:outline-none"
                >
                  <span
                    className={`px-2.5 py-1 rounded-full text-[12px] font-semibold tabular-nums transition-transform group-hover:scale-110 ${
                      layer === 'temp'
                        ? 'bg-primary text-on-primary'
                        : `${aqiMeta.badgeBgClass} ${aqiMeta.badgeTextClass}`
                    } ${isSelected ? 'ring-2 ring-white scale-115 shadow-lg' : ''}`}
                  >
                    {label}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-dark-background/85 text-dark-on-surface text-[11px] font-medium whitespace-nowrap max-w-[140px] truncate">
                    {station.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Station Inspector Panel */}
        <section className="lg:col-span-4 rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-primary dark:text-rainy-accent" />
                Хэмжилтийн станц
              </span>
              <h3 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface dark:text-dark-on-surface mt-1">
                {inspectedStation.name}
              </h3>
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {inspectedStation.subtitle}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className={`font-display text-[32px] leading-[36px] font-bold tabular-nums ${inspectedAqi.textClass}`}>
                {inspectedStation.aqi}
              </span>
              <p className={`text-[12px] font-medium ${inspectedAqi.textClass}`}>
                {inspectedStation.level}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[13px]">
            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Температур</span>
              <p className="text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                {inspectedStation.tempC !== null ? formatTemp(inspectedStation.tempC, tempUnit) : '—'}
              </p>
            </div>
            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">PM2.5</span>
              <p className="text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                {inspectedStation.pm25 !== null ? `${inspectedStation.pm25} мкг/м³` : '—'}
              </p>
            </div>
            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Салхи</span>
              <p className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5 flex items-center gap-1">
                <Wind className="w-3.5 h-3.5 text-primary dark:text-rainy-accent" />
                {inspectedStation.windKmh !== null ? formatWind(inspectedStation.windKmh, windUnit) : '—'}
              </p>
            </div>
            <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Өндөршил</span>
              <p className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                {inspectedStation.elevationM !== null ? `${inspectedStation.elevationM} м` : '1,350 м'}
              </p>
            </div>
          </div>

          <p className="text-[13px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {inspectedStation.advice}
          </p>

          <button
            type="button"
            onClick={() => {
              if (!inspectedStation.isLiveWaqi) {
                selectCity(inspectedStation.id);
              } else {
                selectCity('ulaanbaatar');
              }
              setActiveNav('dashboard');
            }}
            className="w-full py-2.5 px-4 rounded-[12px] bg-primary text-on-primary text-[14px] font-semibold flex items-center justify-center gap-2 hover:bg-primary/90 transition-colors"
          >
            <Navigation className="w-4 h-4" />
            Самбарт энэ байршлыг харах
          </button>
        </section>
      </div>
    </div>
  );
}
