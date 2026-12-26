import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore/lite';
import { OperationType, handleFirestoreError, serverDb as db } from '@/lib/firebase-lite';

export type WeatherThemeKeyLite =
  | 'sunny'
  | 'cloudy'
  | 'rainy'
  | 'snowy'
  | 'stormy'
  | 'night';

export interface WeatherCacheSnapshot {
  tempC: number;
  feelsLikeC: number;
  highC: number;
  lowC: number;
  humid: number;
  windKmh: number;
  windDir: string;
  cond: string;
  uv: string;
  sunrise: string;
  sunset: string;
  theme: WeatherThemeKeyLite;
}

export interface WaqiStation {
  uid: number;
  name: string;
  lat: number;
  lon: number;
  aqi: number;
  level: string;
  time: string;
}

export interface AirApiResponse {
  ok: boolean;
  configured: boolean;
  source?: 'cache' | 'waqi';
  stations: WaqiStation[];
  avgAqi: number;
  level: string;
  cleanest3: WaqiStation[];
  dirtiest3: WaqiStation[];
  stationCount: number;
  weather: WeatherCacheSnapshot | null;
  updatedAt: string;
  error?: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const READING_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours (6 times per 24 hours)
const UB_BOUNDS = '47.65,106.45,48.10,107.50';
const OPEN_METEO_UB_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=47.9077&longitude=106.8832&timezone=Asia%2FUlaanbaatar&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,uv_index_max,sunrise,sunset&forecast_days=1';

const VALID_THEMES: ReadonlySet<WeatherThemeKeyLite> = new Set([
  'sunny',
  'cloudy',
  'rainy',
  'snowy',
  'stormy',
  'night',
]);

export function getAqiLevelName(aqi: number): string {
  if (aqi <= 50) return 'Сайн';
  if (aqi <= 100) return 'Дунд зэрэг';
  if (aqi <= 150) return 'Мэдрэг бүлэгт муу';
  if (aqi <= 200) return 'Муу';
  if (aqi <= 300) return 'Маш муу';
  return 'Аюултай';
}

function clampRounded(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function mapWindDirMn(degreesRaw: unknown): string {
  const deg = Number(degreesRaw);
  if (!Number.isFinite(deg)) return 'Баруун хойд';
  const dirs = [
    'Хойд',
    'Зүүн хойд',
    'Зүүн',
    'Зүүн өмнөд',
    'Өмнөд',
    'Баруун өмнөд',
    'Баруун',
    'Баруун хойд',
  ];
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return dirs[idx] ?? 'Баруун хойд';
}

function mapWeatherCondition(
  codeRaw: unknown,
  isDayRaw: unknown
): { cond: string; theme: WeatherThemeKeyLite } {
  const code = Number(codeRaw);
  const isDay = Number(isDayRaw) !== 0;

  if (code === 0) {
    return {
      cond: isDay ? 'Цэлмэг нартай' : 'Цэлмэг шөнө',
      theme: isDay ? 'sunny' : 'night',
    };
  }
  if (code === 1 || code === 2) {
    return {
      cond: isDay ? 'Бага зэргийн үүлтэй' : 'Шөнө, сийрэг үүлтэй',
      theme: isDay ? 'sunny' : 'night',
    };
  }
  if (code === 3) {
    return { cond: 'Бүрхэг, үүлэрхэг', theme: 'cloudy' };
  }
  if (code === 45 || code === 48) {
    return { cond: 'Манантай', theme: 'cloudy' };
  }
  if ([51, 53, 55, 56, 57].includes(code)) {
    return { cond: 'Шиврээ бороо', theme: 'rainy' };
  }
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return { cond: 'Бороотой', theme: 'rainy' };
  }
  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return { cond: 'Цастай', theme: 'snowy' };
  }
  if ([95, 96, 99].includes(code)) {
    return { cond: 'Аянга цахилгаантай', theme: 'stormy' };
  }

  return {
    cond: isDay ? 'Тогтуун цаг агаар' : 'Тогтуун шөнө',
    theme: isDay ? 'cloudy' : 'night',
  };
}

function formatUvLabel(uvRaw: unknown): string {
  const uvVal = Number(uvRaw);
  const rounded = Number.isFinite(uvVal) ? Math.max(0, Math.round(uvVal)) : 2;
  let label = 'Бага';
  if (rounded >= 11) label = 'Хэт өндөр';
  else if (rounded >= 8) label = 'Маш өндөр';
  else if (rounded >= 6) label = 'Өндөр';
  else if (rounded >= 3) label = 'Дунд';
  return `${rounded} ${label}`.slice(0, 40);
}

function extractTimeHHmm(isoRaw: unknown, fallback: string): string {
  if (typeof isoRaw !== 'string') return fallback;
  const match = isoRaw.match(/T(\d{2}:\d{2})/);
  return (match?.[1] ?? fallback).slice(0, 16);
}

export function normalizeCachedWeather(raw: unknown): WeatherCacheSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const w = raw as Record<string, unknown>;
  const tempC = Number(w.tempC);
  const feelsLikeC = Number(w.feelsLikeC);
  const highC = Number(w.highC);
  const lowC = Number(w.lowC);
  const humid = Number(w.humid);
  const windKmh = Number(w.windKmh);

  if (
    !Number.isFinite(tempC) || tempC < -80 || tempC > 70 ||
    !Number.isFinite(feelsLikeC) || feelsLikeC < -90 || feelsLikeC > 70 ||
    !Number.isFinite(highC) || highC < -80 || highC > 70 ||
    !Number.isFinite(lowC) || lowC < -80 || lowC > 70 ||
    !Number.isFinite(humid) || humid < 0 || humid > 100 ||
    !Number.isFinite(windKmh) || windKmh < 0 || windKmh > 300
  ) {
    return null;
  }

  const windDir = typeof w.windDir === 'string' ? w.windDir.trim() : '';
  const cond = typeof w.cond === 'string' ? w.cond.trim() : '';
  const uv = typeof w.uv === 'string' ? w.uv.trim() : '';
  const sunrise = typeof w.sunrise === 'string' ? w.sunrise.trim() : '';
  const sunset = typeof w.sunset === 'string' ? w.sunset.trim() : '';
  const theme = typeof w.theme === 'string' ? (w.theme as WeatherThemeKeyLite) : null;

  if (
    !windDir || windDir.length > 40 ||
    !cond || cond.length > 80 ||
    !uv || uv.length > 40 ||
    !sunrise || sunrise.length > 16 ||
    !sunset || sunset.length > 16 ||
    !theme || !VALID_THEMES.has(theme)
  ) {
    return null;
  }

  return {
    tempC,
    feelsLikeC,
    highC,
    lowC,
    humid,
    windKmh,
    windDir,
    cond,
    uv,
    sunrise,
    sunset,
    theme,
  };
}

async function fetchLiveWeatherSnapshot(): Promise<WeatherCacheSnapshot | null> {
  try {
    const res = await fetch(OPEN_METEO_UB_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;

    const json = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        wind_direction_10m?: number;
        weather_code?: number;
        is_day?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        uv_index_max?: number[];
        sunrise?: string[];
        sunset?: string[];
      };
    };

    if (!json.current) return null;

    const tempC = clampRounded(json.current.temperature_2m, -80, 70, 0);
    const feelsLikeC = clampRounded(json.current.apparent_temperature, -90, 70, tempC);
    const highC = clampRounded(json.daily?.temperature_2m_max?.[0], -80, 70, Math.max(tempC, tempC + 3));
    const lowC = clampRounded(json.daily?.temperature_2m_min?.[0], -80, 70, Math.min(tempC, tempC - 4));
    const humid = clampRounded(json.current.relative_humidity_2m, 0, 100, 45);
    const windKmh = clampRounded(json.current.wind_speed_10m, 0, 300, 10);
    const windDir = mapWindDirMn(json.current.wind_direction_10m).slice(0, 40);
    const mapped = mapWeatherCondition(json.current.weather_code, json.current.is_day);
    const uv = formatUvLabel(json.daily?.uv_index_max?.[0]);
    const sunrise = extractTimeHHmm(json.daily?.sunrise?.[0], '07:30');
    const sunset = extractTimeHHmm(json.daily?.sunset?.[0], '17:30');

    return normalizeCachedWeather({
      tempC,
      feelsLikeC,
      highC,
      lowC,
      humid,
      windKmh,
      windDir,
      cond: mapped.cond.slice(0, 80),
      uv,
      sunrise,
      sunset,
      theme: mapped.theme,
    });
  } catch {
    return null;
  }
}

function parseTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value === 'object' && value !== null) {
    if ('toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
      return (value as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
      return (value as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

async function shouldRecordReading(): Promise<boolean> {
  const latestQuery = query(
    collection(db, 'readings'),
    orderBy('at', 'desc'),
    limit(1)
  );
  let snap;
  try {
    snap = await getDocs(latestQuery);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'readings');
  }
  if (snap.empty) return true;
  const latestData = snap.docs[0].data() ?? {};
  const latestMs = parseTimestampMs(latestData.at);
  return latestMs === 0 || Date.now() - latestMs >= READING_INTERVAL_MS;
}

export async function getAirQualityPayload(): Promise<{
  status: number;
  body: AirApiResponse;
}> {
  const cacheRef = doc(db, 'cache', 'latest');
  let cacheSnap;
  try {
    cacheSnap = await getDoc(cacheRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'cache/latest');
  }

  let fallbackWeather: WeatherCacheSnapshot | null = null;

  if (cacheSnap.exists()) {
    const cached = cacheSnap.data() ?? {};
    const updatedMs = parseTimestampMs(cached.updatedAt);
    const cachedWeather = normalizeCachedWeather(cached.weather);
    fallbackWeather = cachedWeather;

    if (
      updatedMs > 0 &&
      Date.now() - updatedMs < CACHE_TTL_MS &&
      cachedWeather !== null
    ) {
      const stations: WaqiStation[] = Array.isArray(cached.stations)
        ? (cached.stations as WaqiStation[])
        : [];
      const sortedAsc = [...stations].sort((a, b) => a.aqi - b.aqi);
      const cleanest3 = sortedAsc.slice(0, 3);
      const dirtiest3 = [...sortedAsc].reverse().slice(0, 3);
      const avgAqi = Number(cached.avgAqi || 0);

      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          source: 'cache',
          stations,
          avgAqi,
          level: String(cached.level || getAqiLevelName(avgAqi)),
          cleanest3,
          dirtiest3,
          stationCount: stations.length,
          weather: cachedWeather,
          updatedAt: new Date(updatedMs).toISOString(),
        },
      };
    }
  }

  const waqiToken = process.env.WAQI_TOKEN;
  if (!waqiToken || !waqiToken.trim()) {
    return {
      status: 503,
      body: {
        ok: false,
        configured: false,
        stations: [],
        avgAqi: 0,
        level: 'Тодорхойгүй',
        cleanest3: [],
        dirtiest3: [],
        stationCount: 0,
        weather: null,
        updatedAt: '',
        error: 'WAQI_TOKEN тохируулаагүй байна.',
      },
    };
  }

  const url = `https://api.waqi.info/map/bounds/?latlng=${UB_BOUNDS}&token=${encodeURIComponent(
    waqiToken
  )}`;
  const [waqiRes, liveWeather] = await Promise.all([
    fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) }),
    fetchLiveWeatherSnapshot(),
  ]);

  if (!waqiRes.ok) {
    return {
      status: 502,
      body: {
        ok: false,
        configured: true,
        stations: [],
        avgAqi: 0,
        level: 'Тодорхойгүй',
        cleanest3: [],
        dirtiest3: [],
        stationCount: 0,
        weather: liveWeather ?? fallbackWeather,
        updatedAt: '',
        error: `WAQI request failed with status ${waqiRes.status}`,
      },
    };
  }

  const waqiJson = (await waqiRes.json()) as {
    status?: string;
    data?: Array<{
      uid?: number;
      lat?: number;
      lon?: number;
      aqi?: string | number;
      station?: { name?: string; time?: string };
    }>;
  };

  if (waqiJson.status !== 'ok' || !Array.isArray(waqiJson.data)) {
    return {
      status: 502,
      body: {
        ok: false,
        configured: true,
        stations: [],
        avgAqi: 0,
        level: 'Тодорхойгүй',
        cleanest3: [],
        dirtiest3: [],
        stationCount: 0,
        weather: liveWeather ?? fallbackWeather,
        updatedAt: '',
        error: 'Unexpected WAQI response format',
      },
    };
  }

  const stations: WaqiStation[] = [];
  const seenUids = new Set<number>();
  for (const item of waqiJson.data) {
    if (!item || item.aqi === '-' || item.aqi === null || item.aqi === undefined) {
      continue;
    }
    const numericAqi = Number(item.aqi);
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    const uid = Number(item.uid || 0);
    if (
      !Number.isFinite(numericAqi) ||
      numericAqi < 0 ||
      numericAqi > 1000 ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      !Number.isFinite(uid)
    ) {
      continue;
    }
    if (uid > 0) {
      if (seenUids.has(uid)) continue;
      seenUids.add(uid);
    }
    const aqi = Math.round(numericAqi);
    const cleanName = String(item.station?.name || 'Unknown Station').trim().slice(0, 200);
    stations.push({
      uid,
      name: cleanName || 'Unknown Station',
      lat,
      lon,
      aqi,
      level: getAqiLevelName(aqi),
      time: String(item.station?.time || '').slice(0, 64),
    });
  }

  const boundedStations = stations.slice(0, 100);
  const avgAqi =
    boundedStations.length > 0
      ? Math.round(
          boundedStations.reduce((sum, s) => sum + s.aqi, 0) / boundedStations.length
        )
      : 0;
  const level = getAqiLevelName(avgAqi);

  const sortedAsc = [...boundedStations].sort((a, b) => a.aqi - b.aqi);
  const cleanest3 = sortedAsc.slice(0, 3);
  const dirtiest3 = [...sortedAsc].reverse().slice(0, 3);
  const resolvedWeather = liveWeather ?? fallbackWeather;

  const cachePayload: Record<string, unknown> = {
    stations: boundedStations,
    avgAqi,
    level,
    updatedAt: serverTimestamp(),
  };
  if (resolvedWeather) {
    cachePayload.weather = resolvedWeather;
  }

  try {
    await setDoc(cacheRef, cachePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'cache/latest');
  }

  if (await shouldRecordReading()) {
    try {
      await addDoc(collection(db, 'readings'), {
        avgAqi,
        level,
        stationCount: boundedStations.length,
        at: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'readings');
    }
  }

  const nowIso = new Date().toISOString();

  return {
    status: 200,
    body: {
      ok: true,
      configured: true,
      source: 'waqi',
      stations: boundedStations,
      avgAqi,
      level,
      cleanest3,
      dirtiest3,
      stationCount: boundedStations.length,
      weather: resolvedWeather,
      updatedAt: nowIso,
    },
  };
}
