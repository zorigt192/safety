'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CloudRain,
  MapPin,
  RefreshCw,
  Search,
  Wind,
} from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import { WeatherIllustration } from '@/components/WeatherIllustration';
import {
  formatTemp,
  formatWind,
  UB_TIMEZONE,
  type WeatherThemeKey,
} from '@/lib/weather-data';
import type {
  GovWeatherDay,
  GovWeatherLocation,
  GovWeatherResponse,
} from '@/lib/mongolia-weather-service';

const REFRESH_INTERVAL_MS = 10 * 60 * 1000;

function mapPhenoToThemeClient(phenoText: string, isNight = false): WeatherThemeKey {
  const t = phenoText.toLowerCase();
  if (t.includes('аянга') || t.includes('шуурга')) return 'stormy';
  if (t.includes('цас')) return 'snowy';
  if (t.includes('бороо') || t.includes('хур') || t.includes('тунадас') || t.includes('шивэр')) {
    return 'rainy';
  }
  if (t.includes('үүл') || t.includes('бүрхэг') || t.includes('манан')) return 'cloudy';
  return isNight ? 'night' : 'sunny';
}

function formatUbTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('mn-MN', {
      timeZone: UB_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function formatForecastDateLabel(dateStr: string): { title: string; subtitle: string } {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return { title: dateStr, subtitle: '' };
  const dateObj = new Date(Date.UTC(y, m - 1, d, 4, 0, 0));
  try {
    const weekday = new Intl.DateTimeFormat('mn-MN', {
      timeZone: UB_TIMEZONE,
      weekday: 'short',
    }).format(dateObj);
    const shortDate = `${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')}`;
    const todayUb = new Intl.DateTimeFormat('en-CA', {
      timeZone: UB_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return {
      title: dateStr === todayUb ? 'Өнөөдөр' : weekday,
      subtitle: shortDate,
    };
  } catch {
    return { title: dateStr, subtitle: '' };
  }
}

function pickDaySummary(day: GovWeatherDay) {
  const pheno = day.phenoDay || day.phenoNight || 'Тодорхойгүй';
  const isNightOnly = !day.phenoDay && Boolean(day.phenoNight);
  const windKmh = day.windDayKmh ?? day.windNightKmh;
  const precipPct = day.precipDayPct ?? day.precipNightPct;
  return {
    pheno,
    theme: mapPhenoToThemeClient(pheno, isNightOnly),
    windKmh,
    precipPct,
  };
}

export function MongoliaWeatherPanel() {
  const { tempUnit, windUnit } = useWeather();

  const [data, setData] = useState<GovWeatherResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedProvince, setSelectedProvince] = useState<string>('Нийслэл');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCityKey, setSelectedCityKey] = useState<string>('Нийслэл::Улаанбаатар');

  const fetchForecasts = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/mongolia-weather', { cache: 'no-store' });
      const json = (await res.json()) as GovWeatherResponse & { error?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Цаг агаарын мэдээлэл ачаалж чадсангүй.');
      }
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Сүлжээний алдаа гарлаа.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/mongolia-weather', { cache: 'no-store' });
        const json = (await res.json()) as GovWeatherResponse & { error?: string };
        if (cancelled) return;
        if (!res.ok || !json.ok) {
          throw new Error(json.error || 'Цаг агаарын мэдээлэл ачаалж чадсангүй.');
        }
        setData(json);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Сүлжээний алдаа гарлаа.');
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };

    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) {
        void load();
      }
    }, REFRESH_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  const matchingLocations = useMemo<GovWeatherLocation[]>(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.locations.filter((loc) => {
      if (!q && selectedProvince !== 'ALL' && loc.province !== selectedProvince) {
        return false;
      }
      if (q) {
        return (
          loc.city.toLowerCase().includes(q) ||
          loc.province.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, selectedProvince, searchQuery]);

  const activeLocation = useMemo<GovWeatherLocation | null>(() => {
    if (matchingLocations.length === 0) return null;
    const found = matchingLocations.find(
      (loc) => `${loc.province}::${loc.city}` === selectedCityKey
    );
    return found ?? matchingLocations[0];
  }, [matchingLocations, selectedCityKey]);

  const sourceLabel = useMemo(() => {
    if (!data) return '';
    const t = formatUbTime(data.updatedAt);
    const cacheText =
      data.source === 'cache'
        ? 'Кэш'
        : data.source === 'stale-cache'
        ? 'Хуучин кэш'
        : 'Шинэчлэгдсэн';
    return `${cacheText} ${t} · 10 мин тутамд · ${data.totalLocations} байршил`;
  }, [data]);

  return (
    <section
      aria-label="Монгол улсын ЦУОШГ 5 хоногийн цаг агаарын төлөв"
      className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="w-4 h-4 text-primary dark:text-rainy-accent shrink-0" />
            <h3 className="font-headline text-[18px] leading-[24px] font-semibold text-light-on-surface dark:text-dark-on-surface">
              Монгол улсын 5 хоногийн цаг агаар (ЦУОШГ)
            </h3>
          </div>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
            Эх сурвалж:{' '}
            <a
              href="https://weather.gov.mn/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-dotted hover:text-primary dark:hover:text-rainy-accent"
            >
              weather.gov.mn
            </a>
            {sourceLabel ? ` · ${sourceLabel}` : ' · 10 мин кэш'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedProvince}
            onChange={(e) => {
              setSelectedProvince(e.target.value);
              setSearchQuery('');
            }}
            aria-label="Аймаг эсвэл нийслэл сонгох"
            className="h-9 px-3 rounded-[10px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:border-primary"
          >
            <option value="ALL">Бүх аймаг / нийслэл</option>
            {(data?.provinces ?? []).map((prov) => (
              <option key={prov} value={prov}>
                {prov}
              </option>
            ))}
          </select>

          <div className="relative w-44 sm:w-52">
            <Search className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Сум, хот хайх..."
              aria-label="Сум, хот хайх"
              className="w-full h-9 pl-8 pr-3 rounded-[10px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[13px] text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none focus:border-primary"
            />
          </div>

          <button
            type="button"
            onClick={() => void fetchForecasts(true)}
            disabled={refreshing || loading}
            aria-label="Цаг агаарын мэдээлэл шинэчлэх"
            className="h-9 px-3 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container dark:bg-dark-surface-container-low text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface hover:border-primary transition-colors flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Шинэчлэх</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-36 rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low animate-pulse"
            />
          ))}
        </div>
      ) : error && !data ? (
        <div className="rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-[13px] text-light-on-surface dark:text-dark-on-surface">
            <AlertCircle className="w-4 h-4 text-warning shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchForecasts(true)}
            className="px-3 py-1.5 rounded-[10px] bg-primary text-on-primary text-[12px] font-semibold shrink-0"
          >
            Дахин оролдох
          </button>
        </div>
      ) : (
        <>
          {matchingLocations.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto pr-1">
              {matchingLocations.slice(0, 60).map((loc) => {
                const key = `${loc.province}::${loc.city}`;
                const isSelected =
                  activeLocation &&
                  `${activeLocation.province}::${activeLocation.city}` === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedCityKey(key)}
                    className={`px-2.5 py-1 rounded-[8px] text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 border ${
                      isSelected
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-light-surface-container dark:bg-dark-surface-container-low border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                    }`}
                  >
                    {loc.city}
                    {searchQuery.trim() || selectedProvince === 'ALL' ? (
                      <span className="opacity-70"> · {loc.province}</span>
                    ) : null}
                  </button>
                );
              })}
              {matchingLocations.length > 60 && (
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant px-2">
                  +{matchingLocations.length - 60} байршил (хайлтаар шүүнэ үү)
                </span>
              )}
            </div>
          )}

          {!activeLocation ? (
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant py-6 text-center">
              Хайлтад тохирох сум, хот олдсонгүй.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <p className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                  {activeLocation.city}
                  <span className="font-normal text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {' '}
                    · {activeLocation.province}
                  </span>
                </p>
                {data?.stale && (
                  <span className="text-[11px] text-warning">
                    Шинэ холболт түр саатсан тул кэш харуулж байна
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {activeLocation.days.map((day) => {
                  const label = formatForecastDateLabel(day.date);
                  const summary = pickDaySummary(day);
                  return (
                    <div
                      key={day.date}
                      className="rounded-[14px] bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-3.5 flex flex-col gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                            {label.title}
                          </p>
                          <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                            {label.subtitle}
                          </p>
                        </div>
                        <WeatherIllustration theme={summary.theme} className="w-8 h-8 shrink-0" />
                      </div>

                      <div className="flex items-baseline gap-2 tabular-nums">
                        <span className="font-headline text-[20px] leading-[24px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {day.temperatureDay !== null
                            ? formatTemp(day.temperatureDay, tempUnit)
                            : '—'}
                        </span>
                        <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          / {day.temperatureNight !== null
                            ? formatTemp(day.temperatureNight, tempUnit)
                            : '—'}
                        </span>
                      </div>

                      <p className="text-[11px] leading-[15px] text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2 min-h-[30px]">
                        {summary.pheno}
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        <span className="flex items-center gap-1 whitespace-nowrap">
                          <Wind className="w-3 h-3 shrink-0" />
                          {summary.windKmh !== null ? formatWind(summary.windKmh, windUnit) : '—'}
                        </span>
                        <span className="flex items-center gap-1 whitespace-nowrap">
                          <CloudRain className="w-3 h-3 shrink-0" />
                          {summary.precipPct !== null ? `${summary.precipPct}%` : '—'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
