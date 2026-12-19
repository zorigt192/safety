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

interface MapStationItem extends UbLeafletStation {
  pm25: number | null;
  tempC: number | null;
  windKmh: number | null;
  elevationM: number | null;
  advice: string;
  isLiveWaqi: boolean;
}

const FALLBACK_COORDS: Record<string, [number, number]> = {
  ulaanbaatar: [47.9188, 106.9176],
  bayankhoshuu: [47.958, 106.824],
  zaisan: [47.882, 106.914],
  tolgoit: [47.926, 106.798],
  amgalan: [47.91, 106.985],
  yarmag: [47.885, 106.825],
  sharkhad: [47.922, 107.012],
  darkhan: [49.4867, 105.9228],
  erdenet: [49.0275, 104.0447],
};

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

export function RadarView() {
  const { activeCity, selectCity, tempUnit, windUnit, setActiveNav, airFeed } = useWeather();
  const [scope, setScope] = useState<MapScope>('ulaanbaatar');
  const [layer, setLayer] = useState<MapLayer>('aqi');
  const [inspectedId, setInspectedId] = useState<string>(activeCity.id);
  const [focusTrigger, setFocusTrigger] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [assetError, setAssetError] = useState<string | null>(null);
  const mongoliaMountRef = useRef<HTMLDivElement | null>(null);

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

  const mapStations = useMemo<MapStationItem[]>(() => {
    if (airFeed.stations.length > 0 && layer === 'aqi') {
      return airFeed.stations
        .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon))
        .map((s) => ({
          id: `waqi-${s.uid}`,
          name: s.name,
          subtitle: `WAQI станц · ${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}`,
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
          advice:
            s.aqi > 150
              ? 'Гадаа удаан бүү гар, N95 амны хаалт зүүхийг зөвлөж байна.'
              : s.aqi > 100
                ? 'Мэдрэг бүлгийн хүмүүс гадуур явах хугацаагаа багасгана уу.'
                : 'Агаарын чанар харьцангуй хэвийн байна.',
          isLiveWaqi: true,
        }));
    }

    return CITIES.map((c) => {
      const [lat, lon] = FALLBACK_COORDS[c.id] ?? [47.92, 106.92];
      const labelText =
        layer === 'aqi'
          ? String(c.aqi)
          : layer === 'pm25'
            ? String(Math.round(c.pm25))
            : formatTemp(c.tempC, tempUnit);

      return {
        id: c.id,
        name: c.name,
        subtitle: c.districtNote,
        aqi: c.aqi,
        level: getAqiMeta(c.aqi).level,
        updatedAt: formatStationTime(airFeed.updatedAt),
        lat,
        lon,
        labelText,
        isTempLayer: layer === 'temp',
        pm25: c.pm25,
        tempC: c.tempC,
        windKmh: c.windKmh,
        elevationM: c.elevationM,
        advice: c.advice,
        isLiveWaqi: false,
      };
    });
  }, [airFeed.stations, airFeed.updatedAt, layer, tempUnit]);

  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return mapStations;
    return mapStations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.subtitle.toLowerCase().includes(q)
    );
  }, [mapStations, searchQuery]);

  const inspectedStation =
    mapStations.find((s) => s.id === inspectedId) ?? mapStations[0];
  const inspectedAqi = getAqiMeta(inspectedStation.aqi);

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
              : airFeed.stations.length > 0
                ? `Улаанбаатарын сав газар дахь ${airFeed.stations.length} WAQI станцын шууд хэмжилт`
                : 'Улаанбаатарын сав газар болон бүс нутгийн станцуудын шууд хэмжилт'}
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

            {/* Right-side clickable station list */}
            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-4 flex flex-col gap-2">
              <p className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Станцуудын жагсаалт ({filteredStations.length})
              </p>
              <div className="max-h-48 overflow-y-auto flex flex-col gap-1 pr-1">
                {filteredStations.map((station) => {
                  const isActive = station.id === inspectedStation.id;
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
                      <span className="text-[13px] font-medium truncate">
                        {station.name}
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
      )}
    </div>
  );
}
