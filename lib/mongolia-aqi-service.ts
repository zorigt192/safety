export interface CoordinateQueryPoint {
  id: string;
  lat: number;
  lon: number;
}

export interface SoumAqiReading {
  id: string;
  lat: number;
  lon: number;
  usAqi: number | null;
  pm25: number | null;
  pm10: number | null;
  timestamp: string | null;
  fetchedAt: string;
  available: boolean;
  isEstimated: true;
  dataType: 'modelled';
  source: 'Open-Meteo Air Quality API (CAMS global atmospheric model)';
  attributionUrl: 'https://open-meteo.com/en/docs/air-quality-api';
  cached: boolean;
}

export interface BatchAqiResult {
  ok: true;
  results: SoumAqiReading[];
  total: number;
  cachedCount: number;
  fetchedCount: number;
  source: 'Open-Meteo Air Quality API (CAMS global atmospheric model)';
  isEstimated: true;
  dataType: 'modelled';
  generatedAt: string;
}

export class AqiValidationError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = 'AqiValidationError';
  }
}

export class AqiUpstreamError extends Error {
  status: number;
  retryAfterSeconds?: number;
  constructor(message: string, status = 502, retryAfterSeconds?: number) {
    super(message);
    this.name = 'AqiUpstreamError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const OPEN_METEO_AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 2000;
const MAX_BATCH_SIZE = 60;

interface CacheEntry {
  reading: Omit<SoumAqiReading, 'id' | 'cached'>;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry>();

function buildCoordKey(lat: number, lon: number): string {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

function pruneExpiredCache(now: number): void {
  if (memoryCache.size <= MAX_CACHE_ENTRIES) return;
  for (const [key, entry] of memoryCache.entries()) {
    if (entry.expiresAt <= now) {
      memoryCache.delete(key);
    }
  }
  while (memoryCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (!oldestKey) break;
    memoryCache.delete(oldestKey);
  }
}

export function validateCoordinate(
  latRaw: unknown,
  lonRaw: unknown
): { lat: number; lon: number } {
  const lat = typeof latRaw === 'string' && latRaw.trim() === '' ? NaN : Number(latRaw);
  const lon = typeof lonRaw === 'string' && lonRaw.trim() === '' ? NaN : Number(lonRaw);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new AqiValidationError('Invalid latitude. Must be between -90 and 90.');
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new AqiValidationError('Invalid longitude. Must be between -180 and 180.');
  }

  return {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
  };
}

export function validateBatchPoints(rawPoints: unknown): CoordinateQueryPoint[] {
  if (!Array.isArray(rawPoints) || rawPoints.length === 0) {
    throw new AqiValidationError('Request body must contain a non-empty "points" array.');
  }
  if (rawPoints.length > MAX_BATCH_SIZE) {
    throw new AqiValidationError(
      `Batch limit exceeded. Maximum ${MAX_BATCH_SIZE} coordinates per request.`
    );
  }

  return rawPoints.map((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new AqiValidationError(`Invalid point entry at index ${idx}.`);
    }
    const obj = item as Record<string, unknown>;
    const { lat, lon } = validateCoordinate(obj.lat, obj.lon);
    const idRaw = typeof obj.id === 'string' ? obj.id.trim() : `pt-${idx}`;
    const id = idRaw.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 80) || `pt-${idx}`;
    return { id, lat, lon };
  });
}

function toFiniteNumberOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num * 10) / 10 : null;
}

function toFiniteIntOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : null;
}

export async function fetchBatchAirQuality(
  points: CoordinateQueryPoint[]
): Promise<BatchAqiResult> {
  const now = Date.now();
  const resolvedByIndex: Array<SoumAqiReading | null> = new Array(points.length).fill(null);
  const missingIndices: number[] = [];

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const key = buildCoordKey(pt.lat, pt.lon);
    const cached = memoryCache.get(key);
    if (cached && cached.expiresAt > now) {
      resolvedByIndex[i] = {
        ...cached.reading,
        id: pt.id,
        cached: true,
      };
    } else {
      missingIndices.push(i);
    }
  }

  const cachedCount = points.length - missingIndices.length;
  let fetchedCount = 0;

  if (missingIndices.length > 0) {
    const latList = missingIndices.map((idx) => points[idx].lat.toFixed(4)).join(',');
    const lonList = missingIndices.map((idx) => points[idx].lon.toFixed(4)).join(',');

    const params = new URLSearchParams({
      latitude: latList,
      longitude: lonList,
      current: 'us_aqi,pm2_5,pm10',
      timezone: 'Asia/Ulaanbaatar',
    });

    const upstreamUrl = `${OPEN_METEO_AQ_URL}?${params.toString()}`;
    let upstreamRes: Response;
    try {
      upstreamRes = await fetch(upstreamUrl, {
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      throw new AqiUpstreamError(`Failed to reach Open-Meteo Air Quality API: ${msg}`, 502);
    }

    if (upstreamRes.status === 429) {
      const retryRaw = upstreamRes.headers.get('retry-after');
      const retrySec = retryRaw && Number.isFinite(Number(retryRaw)) ? Number(retryRaw) : 15;
      throw new AqiUpstreamError(
        'Open-Meteo Air Quality API rate limit reached. Please retry shortly.',
        429,
        retrySec
      );
    }

    if (!upstreamRes.ok) {
      throw new AqiUpstreamError(
        `Open-Meteo Air Quality API returned HTTP ${upstreamRes.status}.`,
        502
      );
    }

    const rawJson = await upstreamRes.json();
    const items: Array<Record<string, unknown>> = Array.isArray(rawJson)
      ? rawJson
      : rawJson && typeof rawJson === 'object'
        ? [rawJson as Record<string, unknown>]
        : [];

    const fetchedAt = new Date().toISOString();
    const expiresAt = Date.now() + CACHE_TTL_MS;

    for (let j = 0; j < missingIndices.length; j++) {
      const origIdx = missingIndices[j];
      const pt = points[origIdx];
      const item = items[j];
      const current =
        item && item.current && typeof item.current === 'object'
          ? (item.current as Record<string, unknown>)
          : null;

      const usAqi = current ? toFiniteIntOrNull(current.us_aqi) : null;
      const pm25 = current ? toFiniteNumberOrNull(current.pm2_5) : null;
      const pm10 = current ? toFiniteNumberOrNull(current.pm10) : null;
      const timestamp =
        current && typeof current.time === 'string' && current.time.trim()
          ? current.time.trim()
          : null;

      const available = usAqi !== null || pm25 !== null || pm10 !== null;

      const baseReading: Omit<SoumAqiReading, 'id' | 'cached'> = {
        lat: pt.lat,
        lon: pt.lon,
        usAqi,
        pm25,
        pm10,
        timestamp,
        fetchedAt,
        available,
        isEstimated: true,
        dataType: 'modelled',
        source: 'Open-Meteo Air Quality API (CAMS global atmospheric model)',
        attributionUrl: 'https://open-meteo.com/en/docs/air-quality-api',
      };

      const key = buildCoordKey(pt.lat, pt.lon);
      memoryCache.set(key, { reading: baseReading, expiresAt });

      resolvedByIndex[origIdx] = {
        ...baseReading,
        id: pt.id,
        cached: false,
      };
      fetchedCount += 1;
    }

    pruneExpiredCache(Date.now());
  }

  return {
    ok: true,
    results: resolvedByIndex.filter((r): r is SoumAqiReading => r !== null),
    total: points.length,
    cachedCount,
    fetchedCount,
    source: 'Open-Meteo Air Quality API (CAMS global atmospheric model)',
    isEstimated: true,
    dataType: 'modelled',
    generatedAt: new Date().toISOString(),
  };
}
