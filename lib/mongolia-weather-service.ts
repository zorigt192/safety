import type { WeatherThemeKey } from '@/lib/weather-data';

const WEATHER_GOV_URL = 'https://weather.gov.mn/api/get/forecasts';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const FETCH_TIMEOUT_MS = 12_000;
const MAX_LOCATIONS = 500;
const MAX_DAYS_PER_LOCATION = 7;

export interface GovWeatherDay {
  date: string;
  temperatureNight: number | null;
  temperatureDay: number | null;
  phenoIdNight: number | null;
  phenoNight: string;
  phenoIdDay: number | null;
  phenoDay: string;
  precipNightPct: number | null;
  precipDayPct: number | null;
  windNightMs: number | null;
  windDayMs: number | null;
  windNightKmh: number | null;
  windDayKmh: number | null;
}

export interface GovWeatherLocation {
  province: string;
  city: string;
  days: GovWeatherDay[];
}

export interface GovWeatherCacheEntry {
  locations: GovWeatherLocation[];
  provinces: string[];
  updatedAt: number;
  expiresAt: number;
}

export type GovWeatherSource = 'weather.gov.mn' | 'cache' | 'stale-cache';

export interface GovWeatherResponse {
  ok: true;
  source: GovWeatherSource;
  stale: boolean;
  cacheTtlSeconds: number;
  updatedAt: string;
  nextRefreshAt: string;
  totalLocations: number;
  matchedCount: number;
  provinces: string[];
  locations: GovWeatherLocation[];
}

export class WeatherGovError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'WeatherGovError';
    this.status = status;
  }
}

let cachedEntry: GovWeatherCacheEntry | null = null;
let inFlightFetch: Promise<GovWeatherCacheEntry> | null = null;

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function cleanText(raw: string | undefined, maxLen = 100): string {
  if (!raw) return '';
  return decodeXmlEntities(raw)
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?(?:\\/>|>([\\s\\S]*?)<\\/${tagName}>)`, 'i');
  const match = re.exec(block);
  if (!match || match[1] === undefined) return '';
  return match[1];
}

function parseIntOrNull(raw: string, min: number, max: number): number | null {
  const trimmed = cleanText(raw, 16);
  if (!trimmed) return null;
  if (!/^-?\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(min, Math.min(max, parsed));
}

function parseForecastXml(xml: string): GovWeatherLocation[] {
  const locations: GovWeatherLocation[] = [];
  const itemRegex = /<forecast5day\b[^>]*>([\s\S]*?)<\/forecast5day>/gi;
  let itemMatch: RegExpExecArray | null;

  while ((itemMatch = itemRegex.exec(xml)) !== null) {
    if (locations.length >= MAX_LOCATIONS) break;
    const itemBlock = itemMatch[1];
    const province = cleanText(extractTag(itemBlock, 'province'), 64);
    const city = cleanText(extractTag(itemBlock, 'city'), 80);
    if (!province || !city) continue;

    const dataBlock = extractTag(itemBlock, 'data') || itemBlock;
    const days: GovWeatherDay[] = [];
    const weatherRegex = /<weather\b[^>]*>([\s\S]*?)<\/weather>/gi;
    let weatherMatch: RegExpExecArray | null;

    while ((weatherMatch = weatherRegex.exec(dataBlock)) !== null) {
      if (days.length >= MAX_DAYS_PER_LOCATION) break;
      const w = weatherMatch[1];
      const dateRaw = cleanText(extractTag(w, 'date'), 16);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) continue;

      const windNightMs = parseIntOrNull(extractTag(w, 'windNight'), 0, 80);
      const windDayMs = parseIntOrNull(extractTag(w, 'windDay'), 0, 80);

      days.push({
        date: dateRaw,
        temperatureNight: parseIntOrNull(extractTag(w, 'temperatureNight'), -70, 60),
        temperatureDay: parseIntOrNull(extractTag(w, 'temperatureDay'), -70, 60),
        phenoIdNight: parseIntOrNull(extractTag(w, 'phenoIdNight'), 0, 200),
        phenoNight: cleanText(extractTag(w, 'phenoNight'), 80),
        phenoIdDay: parseIntOrNull(extractTag(w, 'phenoIdDay'), 0, 200),
        phenoDay: cleanText(extractTag(w, 'phenoDay'), 80),
        precipNightPct: parseIntOrNull(extractTag(w, 'Percentage_Precipitation_Night'), 0, 100),
        precipDayPct: parseIntOrNull(extractTag(w, 'Percentage_Precipitation_Day'), 0, 100),
        windNightMs,
        windDayMs,
        windNightKmh: windNightMs !== null ? Math.round(windNightMs * 3.6) : null,
        windDayKmh: windDayMs !== null ? Math.round(windDayMs * 3.6) : null,
      });
    }

    if (days.length > 0) {
      locations.push({ province, city, days });
    }
  }

  return locations;
}

async function fetchFromWeatherGov(): Promise<GovWeatherCacheEntry> {
  let response: Response;
  try {
    response = await fetch(WEATHER_GOV_URL, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Accept: 'application/xml, text/xml, */*',
        'User-Agent': 'AgaarUB/1.0 (https://weather.gov.mn forecast cache)',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    throw new WeatherGovError(`weather.gov.mn холбогдож чадсангүй: ${msg}`, 502);
  }

  if (!response.ok) {
    throw new WeatherGovError(
      `weather.gov.mn хариу алдаатай байна (HTTP ${response.status}).`,
      502
    );
  }

  const xml = await response.text();
  if (!xml || xml.length > 5_000_000) {
    throw new WeatherGovError('weather.gov.mn өгөгдөл хоосон эсвэл хэт том байна.', 502);
  }

  const locations = parseForecastXml(xml);
  if (locations.length === 0) {
    throw new WeatherGovError('weather.gov.mn XML өгөгдлийг задалж чадсангүй.', 502);
  }

  const provinceSet = new Set<string>();
  for (const loc of locations) {
    provinceSet.add(loc.province);
  }
  const provinces = Array.from(provinceSet).sort((a, b) => a.localeCompare(b, 'mn'));

  const now = Date.now();
  return {
    locations,
    provinces,
    updatedAt: now,
    expiresAt: now + CACHE_TTL_MS,
  };
}

export async function getMongoliaWeatherForecasts(options?: {
  province?: string;
  query?: string;
}): Promise<GovWeatherResponse> {
  const now = Date.now();
  let entry: GovWeatherCacheEntry;
  let source: GovWeatherSource;
  let stale = false;

  if (cachedEntry && now < cachedEntry.expiresAt) {
    entry = cachedEntry;
    source = 'cache';
  } else {
    try {
      if (!inFlightFetch) {
        inFlightFetch = fetchFromWeatherGov().finally(() => {
          inFlightFetch = null;
        });
      }
      entry = await inFlightFetch;
      cachedEntry = entry;
      source = 'weather.gov.mn';
    } catch (err) {
      if (cachedEntry) {
        entry = cachedEntry;
        source = 'stale-cache';
        stale = true;
      } else {
        throw err;
      }
    }
  }

  const provinceFilter = (options?.province ?? '').trim().slice(0, 64).toLowerCase();
  const queryFilter = (options?.query ?? '').trim().slice(0, 64).toLowerCase();

  const filtered = entry.locations.filter((loc) => {
    if (provinceFilter && loc.province.toLowerCase() !== provinceFilter) {
      return false;
    }
    if (queryFilter) {
      const hayCity = loc.city.toLowerCase();
      const hayProv = loc.province.toLowerCase();
      if (!hayCity.includes(queryFilter) && !hayProv.includes(queryFilter)) {
        return false;
      }
    }
    return true;
  });

  return {
    ok: true,
    source,
    stale,
    cacheTtlSeconds: CACHE_TTL_MS / 1000,
    updatedAt: new Date(entry.updatedAt).toISOString(),
    nextRefreshAt: new Date(entry.expiresAt).toISOString(),
    totalLocations: entry.locations.length,
    matchedCount: filtered.length,
    provinces: entry.provinces,
    locations: filtered,
  };
}

export function mapPhenoToTheme(phenoText: string, isNight = false): WeatherThemeKey {
  const t = phenoText.toLowerCase();
  if (t.includes('аянга') || t.includes('шуурга')) return 'stormy';
  if (t.includes('цас')) return 'snowy';
  if (t.includes('бороо') || t.includes('хур') || t.includes('тунадас') || t.includes('шивэр')) {
    return 'rainy';
  }
  if (t.includes('үүл') || t.includes('бүрхэг') || t.includes('манан')) return 'cloudy';
  return isNight ? 'night' : 'sunny';
}
