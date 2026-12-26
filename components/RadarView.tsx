'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ExternalLink, MapPin, Navigation, Search, Wind } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { CITIES, formatTemp, formatWind, getAqiMeta } from '@/lib/weather-data';
import type { UbLeafletStation } from '@/components/UlaanbaatarLeafletMap';

const UlaanbaatarLeafletMap = dynamic(
  () => import('@/components/UlaanbaatarLeafletMap'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-light-surface-container dark:bg-dark-surface text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Газрын зураг ачаалж байна...
      </div>
    ),
  }
);

type MapScope = 'mongolia' | 'ulaanbaatar';
type MapLayer = 'aqi' | 'pm25' | 'temp';
type StationSourceFilter = 'all' | 'waqi' | 'cams';

interface CamsReadingLite {
  id: string;
  usAqi: number | null;
  pm25: number | null;
  pm10: number | null;
  timestamp: string | null;
  available: boolean;
}

interface MapStationItem extends UbLeafletStation {
  pm25: number | null;
  tempC: number | null;
  windKmh: number | null;
  elevationM: number | null;
  advice: string;
  sourceKind: 'waqi' | 'cams' | 'static';
  cityId: string | null;
}

function getAdviceForAqi(aqi: number): string {
  if (aqi > 150) {
    return 'Гадаа удаан бүү гар, N95 амны хаалт зүүхийг зөвлөж байна.';
  }
  if (aqi > 100) {
    return 'Мэдрэг бүлгийн хүмүүс гадуур явах хугацаагаа багасгана уу.';
  }
  return 'Агаарын чанар харьцангуй хэвийн байна.';
}

function isNearCoordinate(
  latA: number,
  lonA: number,
  latB: number,
  lonB: number,
  thresholdDeg = 0.008
): boolean {
  return Math.abs(latA - latB) < thresholdDeg && Math.abs(lonA - lonB) < thresholdDeg;
}


function getBadgeHex(aqi: number): { bg: string; fg: string } {
  if (aqi <= 50) return { bg: '#00E400', fg: '#080F20' };
  if (aqi <= 100) return { bg: '#FFDE33', fg: '#080F20' };
  if (aqi <= 150) return { bg: '#FF7E00', fg: '#080F20' };
  if (aqi <= 200) return { bg: '#FF0000', fg: '#FFFFFF' };
  if (aqi <= 300) return { bg: '#8F3F97', fg: '#FFFFFF' };
  return { bg: '#7E0023', fg: '#FFFFFF' };
}

function formatStationTime(rawTime: string | null | undefined): string {
  if (!rawTime) return 'Тодорхойгүй';
  const d = new Date(rawTime);
  if (Number.isNaN(d.getTime())) return rawTime;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

declare global {
  interface Window {
    AraapMongoliaAqi?: {
      mount: (containerOrId: string | HTMLElement) => unknown;
      unmount: () => void;
    };
  }
}

let vendorScriptsPromise: Promise<void> | null = null;

function ensureStylesheet(id: string, href: string): void {
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

function loadScriptOnce(id: string, src: string): Promise<void> {
  const existing = document.getElementById(id) as HTMLScriptElement | null;
  if (existing) {
    if (existing.dataset.loaded === 'true') return Promise.resolve();
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      });
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = false;
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.body.appendChild(script);
  });
}

function ensureMongoliaMapAssets(): Promise<void> {
  ensureStylesheet('araap-leaflet-css', '/vendor/leaflet.css');
  ensureStylesheet('araap-mongolia-aqi-css', '/css/mongolia-aqi.css');

  if (window.AraapMongoliaAqi) {
    return Promise.resolve();
  }
  if (vendorScriptsPromise) {
    return vendorScriptsPromise;
  }

  vendorScriptsPromise = loadScriptOnce('araap-leaflet-js', '/vendor/leaflet.js')
    .then(() => loadScriptOnce('araap-turf-js', '/vendor/turf.min.js'))
    .then(() => loadScriptOnce('araap-mongolia-aqi-js', '/js/mongolia-aqi-map.js'))
    .catch((err) => {
      vendorScriptsPromise = null;
      throw err;
    });

  return vendorScriptsPromise;
}

const UB_DISTRICT_POINTS = CITIES.filter((c) => c.category === 'district');

export function RadarView() {
  const { activeCity, selectCity, tempUnit, windUnit, setActiveNav, airFeed } = useWeather();
  const [scope, setScope] = useState<MapScope>('ulaanbaatar');
  const [layer, setLayer] = useState<MapLayer>('aqi');
  const [sourceFilter, setSourceFilter] = useState<StationSourceFilter>('all');
  const [camsMap, setCamsMap] = useState<Record<string, CamsReadingLite>>({});
  const [camsLoading, setCamsLoading] = useState<boolean>(false);
  const [inspectedId, setInspectedId] = useState<string>(activeCity.id);
  const [focusTrigger, setFocusTrigger] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const mongoliaMountRef = useRef<HTMLDivElement | null>(null);
  const camsRequestedRef = useRef<boolean>(false);

  useEffect(() => {
    if (scope !== 'ulaanbaatar' || camsRequestedRef.current) return;
    camsRequestedRef.current = true;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) setCamsLoading(true);
    });

    fetch('/api/aqi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        points: UB_DISTRICT_POINTS.map((c) => ({ id: c.id, lat: c.lat, lon: c.lon })),
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; results?: CamsReadingLite[] } | null) => {
        if (cancelled || !data?.ok || !Array.isArray(data.results)) return;
        const next: Record<string, CamsReadingLite> = {};
        for (const item of data.results) {
          if (item && item.id) {
            next[item.id] = item;
          }
        }
        setCamsMap(next);
      })
      .catch(() => {
        // Keep WAQI ground stations visible if Open-Meteo batch fails
      })
      .finally(() => {
        if (!cancelled) setCamsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scope]);

  useEffect(() => {
    if (scope !== 'mongolia') {
      window.AraapMongoliaAqi?.unmount();
      return;
    }

    let cancelled = false;
    ensureMongoliaMapAssets()
      .then(() => {
        if (cancelled || !mongoliaMountRef.current) return;
        setAssetError(null);
        window.AraapMongoliaAqi?.mount(mongoliaMountRef.current);
      })
      .catch((err) => {
        if (cancelled) return;
        setAssetError(err instanceof Error ? err.message : 'Газрын зургийн сан ачаалж чадсангүй.');
      });

    return () => {
      cancelled = true;
      window.AraapMongoliaAqi?.unmount();
    };
  }, [scope]);

  const { allAqiStations, waqiCount, camsCount } = useMemo(() => {
    const waqiItems: MapStationItem[] = airFeed.stations
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon))
      .map((s) => ({
        id: `waqi-${s.uid}`,
        name: s.name,
        subtitle: `WAQI шууд хэмжилт · ${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}`,
        aqi: s.aqi,
        level: s.level,
        updatedAt: formatStationTime(s.time || airFeed.updatedAt),
        lat: s.lat,
        lon: s.lon,
        labelText: String(s.aqi),
        isTempLayer: false,
        pm25: null,
        tempC: null,
        windKmh: null,
        elevationM: null,
        advice: getAdviceForAqi(s.aqi),
        sourceKind: 'waqi',
        cityId: 'ulaanbaatar',
      }));

    const camsItems: MapStationItem[] = [];
    for (const c of UB_DISTRICT_POINTS) {
      const reading = camsMap[c.id];
      if (!reading || !reading.available || reading.usAqi === null) continue;
      const overlapsWaqi = waqiItems.some((w) =>
        isNearCoordinate(c.lat, c.lon, w.lat, w.lon, 0.008)
      );
      if (overlapsWaqi) continue;
      const aqiVal = Math.round(reading.usAqi);
      camsItems.push({
        id: `cams-${c.id}`,
        name: c.name,
        subtitle: `Open-Meteo (загварчилсан) · ${c.districtNote}`,
        aqi: aqiVal,
        level: getAqiMeta(aqiVal).level,
        updatedAt: formatStationTime(reading.timestamp || airFeed.updatedAt),
        lat: c.lat,
        lon: c.lon,
        labelText: String(aqiVal),
        isTempLayer: false,
        pm25: reading.pm25 !== null ? Math.round(reading.pm25 * 10) / 10 : null,
        tempC: null,
        windKmh: null,
        elevationM: c.elevationM,
        advice: getAdviceForAqi(aqiVal),
        sourceKind: 'cams',
        cityId: c.id,
      });
    }

    return {
      allAqiStations: [...waqiItems, ...camsItems],
      waqiCount: waqiItems.length,
      camsCount: camsItems.length,
    };
  }, [airFeed.stations, airFeed.updatedAt, camsMap]);

  const mapStations = useMemo<MapStationItem[]>(() => {
    if (layer === 'aqi' && allAqiStations.length > 0) {
      if (sourceFilter === 'waqi') {
        return allAqiStations.filter((s) => s.sourceKind === 'waqi');
      }
      if (sourceFilter === 'cams') {
        return allAqiStations.filter((s) => s.sourceKind === 'cams');
      }
      return allAqiStations;
    }

    return CITIES.map((c) => {
      const cams = camsMap[c.id];
      const livePm25 =
        cams && cams.available && cams.pm25 !== null
          ? Math.round(cams.pm25 * 10) / 10
          : c.pm25;
      const liveAqi =
        cams && cams.available && cams.usAqi !== null ? Math.round(cams.usAqi) : c.aqi;
      const hasLiveCams = Boolean(cams && cams.available && (cams.pm25 !== null || cams.usAqi !== null));
      const labelText =
        layer === 'aqi'
          ? String(liveAqi)
          : layer === 'pm25'
            ? String(Math.round(livePm25))
            : formatTemp(c.tempC, tempUnit);

      return {
        id: c.id,
        name: c.name,
        subtitle: hasLiveCams
          ? `Open-Meteo (загварчилсан) · ${c.districtNote}`
          : c.districtNote,
        aqi: liveAqi,
        level: getAqiMeta(liveAqi).level,
        updatedAt: formatStationTime(
          hasLiveCams ? cams?.timestamp || airFeed.updatedAt : airFeed.updatedAt
        ),
        lat: c.lat,
        lon: c.lon,
        labelText,
        isTempLayer: layer === 'temp',
        pm25: livePm25,
        tempC: c.tempC,
        windKmh: c.windKmh,
        elevationM: c.elevationM,
        advice: hasLiveCams ? getAdviceForAqi(liveAqi) : c.advice,
        sourceKind: hasLiveCams ? 'cams' : 'static',
        cityId: c.id,
      };
    });
  }, [allAqiStations, sourceFilter, airFeed.updatedAt, camsMap, layer, tempUnit]);

  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mapStations;
    return mapStations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q)
    );
  }, [mapStations, searchQuery]);

  const inspectedStation: MapStationItem | undefined =
    mapStations.find((s) => s.id === inspectedId) ?? mapStations[0];
  const inspectedAqi = getAqiMeta(inspectedStation?.aqi ?? 0);

  const handleFocusStation = (stationId: string) => {
    setInspectedId(stationId);
    setFocusTrigger((prev) => prev + 1);
    setSearchOpen(false);
  };

  return (
    <div className="p-4 sm:p-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            Агаарын чанарын хяналтын газрын зураг
          </h2>
          <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            {scope === 'mongolia'
              ? 'Монгол улсын 21 аймаг, 330 сум, Улаанбаатарын 9 дүүрэг · Open-Meteo загварчилсан тооцоолол'
              : waqiCount > 0 || camsCount > 0
                ? `${waqiCount} WAQI шууд + ${camsCount} Open-Meteo загварчилсан станц${camsLoading ? ' (ачаалж байна...)' : ''}`
                : 'Улаанбаатарын сав газар болон бүс нутгийн станцуудын хэмжилт'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-[14px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={() => setScope('mongolia')}
              className={`px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'mongolia'
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              Монгол орон (339 сум)
            </button>
            <button
              type="button"
              onClick={() => setScope('ulaanbaatar')}
              className={`px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                scope === 'ulaanbaatar'
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              Улаанбаатар (WAQI)
            </button>
          </div>

          {scope === 'mongolia' ? (
            <a
              href="/mongolia-map.html"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[12px] text-[13px] font-medium border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-primary transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Дан хуудсаар нээх
            </a>
          ) : (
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
          )}
        </div>
      </div>

      {scope === 'mongolia' ? (
        assetError ? (
          <div className="rounded-[18px] bg-red-950/40 border border-red-500/40 p-6 text-red-200 text-[14px]">
            {assetError}
          </div>
        ) : (
          <div id="araap-mongolia-map-container" ref={mongoliaMountRef} />
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Leaflet Map Canvas */}
          <section className="lg:col-span-8 rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-3">
            {/* Station Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 160)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredStations.length > 0) {
                    const match = filteredStations[0];
                    setSearchQuery(match.name);
                    handleFocusStation(match.id);
                  } else if (e.key === 'Escape') {
                    setSearchOpen(false);
                  }
                }}
                placeholder="Станцын нэрээр хайх..."
                aria-label="Станцын нэрээр хайх"
                className="w-full pl-9 pr-3 py-2 rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-primary"
              />

              {searchOpen && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-[1000] rounded-[12px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shadow-xl max-h-56 overflow-y-auto">
                  {filteredStations.length === 0 ? (
                    <p className="px-3 py-2.5 text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Тохирох станц олдсонгүй
                    </p>
                  ) : (
                    filteredStations.map((station) => {
                      const badge = getBadgeHex(station.aqi);
                      return (
                        <button
                          key={station.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setSearchQuery(station.name);
                            handleFocusStation(station.id);
                          }}
                          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
                        >
                          <span className="text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                            {station.name}
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0"
                            style={{ backgroundColor: badge.bg, color: badge.fg }}
                          >
                            {station.aqi}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {layer === 'aqi' && (waqiCount > 0 || camsCount > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as StationSourceFilter, label: `Бүгд (${waqiCount + camsCount})` },
                  { id: 'waqi' as StationSourceFilter, label: `WAQI шууд (${waqiCount})` },
                  { id: 'cams' as StationSourceFilter, label: `Open-Meteo (${camsCount})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSourceFilter(opt.id)}
                    className={`px-2.5 py-1 rounded-[10px] text-[12px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      sourceFilter === opt.id
                        ? 'bg-primary/15 border-primary text-primary dark:text-rainy-accent'
                        : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative h-[440px] rounded-[14px] overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant">
              <UlaanbaatarLeafletMap
                stations={mapStations}
                selectedId={inspectedStation?.id ?? null}
                focusTrigger={focusTrigger}
                onSelectStation={(id) => {
                  setInspectedId(id);
                }}
              />
            </div>
          </section>

          {/* Station Inspector & Clickable List Panel */}
          <section className="lg:col-span-4 rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-6 flex flex-col gap-5">
            {inspectedStation ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-primary dark:text-rainy-accent" />
                      {inspectedStation.sourceKind === 'waqi'
                        ? 'WAQI шууд хэмжилт'
                        : inspectedStation.sourceKind === 'cams'
                          ? 'Open-Meteo (загварчилсан)'
                          : 'Хэмжилтийн станц'}
                    </span>
                    <h3 className="font-headline text-[20px] leading-[26px] font-semibold text-light-on-surface dark:text-dark-on-surface mt-1">
                      {inspectedStation.name}
                    </h3>
                    <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {inspectedStation.subtitle}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-display text-[32px] leading-[36px] font-bold tabular-nums ${inspectedAqi.textClass}`}
                    >
                      {inspectedStation.aqi}
                    </span>
                    <p className={`text-[12px] font-medium ${inspectedAqi.textClass}`}>
                      {inspectedStation.level}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-[13px]">
                  <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Температур
                    </span>
                    <p className="text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                      {inspectedStation.tempC !== null ? formatTemp(inspectedStation.tempC, tempUnit) : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      PM2.5
                    </span>
                    <p className="text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                      {inspectedStation.pm25 !== null ? `${inspectedStation.pm25} мкг/м³` : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Салхи
                    </span>
                    <p className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5 flex items-center gap-1">
                      <Wind className="w-3.5 h-3.5 text-primary dark:text-rainy-accent" />
                      {inspectedStation.windKmh !== null ? formatWind(inspectedStation.windKmh, windUnit) : '—'}
                    </p>
                  </div>
                  <div className="p-3 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Шинэчилсэн
                    </span>
                    <p className="text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums mt-0.5">
                      {inspectedStation.updatedAt}
                    </p>
                  </div>
                </div>

                <p className="text-[13px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {inspectedStation.advice}
                </p>
              </>
            ) : (
              <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Сонгосон шүүлтүүрт тохирох станц олдсонгүй.
              </p>
            )}

            {/* Right-side clickable station list */}
            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-2">
              <p className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Станцуудын жагсаалт ({filteredStations.length})
              </p>
              <div className="max-h-48 overflow-y-auto flex flex-col gap-1 pr-1">
                {filteredStations.map((station) => {
                  const isActive = station.id === inspectedStation?.id;
                  const badge = getBadgeHex(station.aqi);
                  return (
                    <button
                      key={station.id}
                      type="button"
                      onClick={() => handleFocusStation(station.id)}
                      className={`w-full px-3 py-2 rounded-[10px] flex items-center justify-between gap-2 text-left transition-colors ${
                        isActive
                          ? 'bg-primary/15 text-light-on-surface dark:text-dark-on-surface'
                          : 'hover:bg-light-surface-container dark:hover:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface'
                      }`}
                    >
                      <span className="min-w-0 flex flex-col">
                        <span className="text-[13px] font-medium truncate">
                          {station.name}
                        </span>
                        <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          {station.sourceKind === 'waqi'
                            ? 'WAQI шууд'
                            : station.sourceKind === 'cams'
                              ? 'Open-Meteo загварчилсан'
                              : station.subtitle}
                        </span>
                      </span>
                      <span
                        className="min-w-[34px] h-[24px] px-1.5 rounded-full text-[11px] font-bold tabular-nums inline-flex items-center justify-center shrink-0"
                        style={{ backgroundColor: badge.bg, color: badge.fg }}
                      >
                        {station.aqi}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                selectCity(inspectedStation?.cityId ?? 'ulaanbaatar');
                setActiveNav('dashboard');
              }}
              className="w-full py-2.5 px-4 rounded-[12px] bg-primary text-on-primary text-[14px] font-semibold flex items-center justify-center gap-2 hover:bg-primary/90 transition-colors"
            >
              <Navigation className="w-4 h-4" />
              Самбарт энэ байршлыг харах
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
