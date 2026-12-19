const OPEN_METEO_AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 2000;
const MAX_BATCH_SIZE = 60;

const memoryCache = new Map();

function buildCoordKey(lat, lon) {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

function pruneCache() {
  const now = Date.now();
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

function validateCoordinate(latRaw, lonRaw) {
  const lat = typeof latRaw === 'string' && latRaw.trim() === '' ? NaN : Number(latRaw);
  const lon = typeof lonRaw === 'string' && lonRaw.trim() === '' ? NaN : Number(lonRaw);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    const err = new Error('Invalid latitude. Must be between -90 and 90.');
    err.status = 400;
    throw err;
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    const err = new Error('Invalid longitude. Must be between -180 and 180.');
    err.status = 400;
    throw err;
  }

  return {
    lat: Math.round(lat * 10000) / 10000,
    lon: Math.round(lon * 10000) / 10000,
  };
}

function validateBatchPoints(rawPoints) {
  if (!Array.isArray(rawPoints) || rawPoints.length === 0) {
    const err = new Error('Request body must contain a non-empty "points" array.');
    err.status = 400;
    throw err;
  }
  if (rawPoints.length > MAX_BATCH_SIZE) {
    const err = new Error(`Batch limit exceeded. Maximum ${MAX_BATCH_SIZE} coordinates per request.`);
    err.status = 400;
    throw err;
  }

  return rawPoints.map((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      const err = new Error(`Invalid point entry at index ${idx}.`);
      err.status = 400;
      throw err;
    }
    const { lat, lon } = validateCoordinate(item.lat, item.lon);
    const idRaw = typeof item.id === 'string' ? item.id.trim() : `pt-${idx}`;
    const id = idRaw.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 80) || `pt-${idx}`;
    return { id, lat, lon };
  });
}

function toFiniteNumberOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num * 10) / 10 : null;
}

function toFiniteIntOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : null;
}

async function fetchBatchAirQuality(points) {
  const now = Date.now();
  const resolvedByIndex = new Array(points.length).fill(null);
  const missingIndices = [];

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const cached = memoryCache.get(buildCoordKey(pt.lat, pt.lon));
    if (cached && cached.expiresAt > now) {
      resolvedByIndex[i] = { ...cached.reading, id: pt.id, cached: true };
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

    const upstreamRes = await fetch(`${OPEN_METEO_AQ_URL}?${params.toString()}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });

    if (upstreamRes.status === 429) {
      const retryRaw = upstreamRes.headers.get('retry-after');
      const retrySec = retryRaw && Number.isFinite(Number(retryRaw)) ? Number(retryRaw) : 15;
      const err = new Error('Open-Meteo Air Quality API rate limit reached. Please retry shortly.');
      err.status = 429;
      err.retryAfterSeconds = retrySec;
      throw err;
    }

    if (!upstreamRes.ok) {
      const err = new Error(`Open-Meteo Air Quality API returned HTTP ${upstreamRes.status}.`);
      err.status = 502;
      throw err;
    }

    const rawJson = await upstreamRes.json();
    const items = Array.isArray(rawJson)
      ? rawJson
      : rawJson && typeof rawJson === 'object'
        ? [rawJson]
        : [];

    const fetchedAt = new Date().toISOString();
    const expiresAt = Date.now() + CACHE_TTL_MS;

    for (let j = 0; j < missingIndices.length; j++) {
      const origIdx = missingIndices[j];
      const pt = points[origIdx];
      const item = items[j];
      const current = item && item.current && typeof item.current === 'object' ? item.current : null;

      const usAqi = current ? toFiniteIntOrNull(current.us_aqi) : null;
      const pm25 = current ? toFiniteNumberOrNull(current.pm2_5) : null;
      const pm10 = current ? toFiniteNumberOrNull(current.pm10) : null;
      const timestamp =
        current && typeof current.time === 'string' && current.time.trim()
          ? current.time.trim()
          : null;

      const baseReading = {
        lat: pt.lat,
        lon: pt.lon,
        usAqi,
        pm25,
        pm10,
        timestamp,
        fetchedAt,
        available: usAqi !== null || pm25 !== null || pm10 !== null,
        isEstimated: true,
        dataType: 'modelled',
        source: 'Open-Meteo Air Quality API (CAMS global atmospheric model)',
        attributionUrl: 'https://open-meteo.com/en/docs/air-quality-api',
      };

      memoryCache.set(buildCoordKey(pt.lat, pt.lon), { reading: baseReading, expiresAt });
      resolvedByIndex[origIdx] = { ...baseReading, id: pt.id, cached: false };
      fetchedCount += 1;
    }

    pruneCache();
  }

  return {
    ok: true,
    results: resolvedByIndex.filter(Boolean),
    total: points.length,
    cachedCount,
    fetchedCount,
    source: 'Open-Meteo Air Quality API (CAMS global atmospheric model)',
    isEstimated: true,
    dataType: 'modelled',
    generatedAt: new Date().toISOString(),
  };
}

module.exports = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const query = req.query || {};
      const { lat, lon } = validateCoordinate(query.lat, query.lon);
      const idRaw = typeof query.id === 'string' ? query.id : 'point';
      const id = idRaw.replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 80) || 'point';

      const batch = await fetchBatchAirQuality([{ id, lat, lon }]);
      res.setHeader(
        'Cache-Control',
        'public, max-age=600, s-maxage=600, stale-while-revalidate=300'
      );
      return res.status(200).json({
        ok: true,
        reading: batch.results[0],
        source: batch.source,
        isEstimated: true,
        dataType: 'modelled',
        generatedAt: batch.generatedAt,
      });
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') {
        try {
          body = JSON.parse(body);
        } catch {
          return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
        }
      }
      const rawPoints =
        body && typeof body === 'object' && !Array.isArray(body) ? body.points : null;
      const points = validateBatchPoints(rawPoints);
      const result = await fetchBatchAirQuality(points);
      return res.status(200).json(result);
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  } catch (err) {
    const status = err && typeof err.status === 'number' ? err.status : 500;
    if (err && err.retryAfterSeconds) {
      res.setHeader('Retry-After', String(err.retryAfterSeconds));
    }
    return res.status(status).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to fetch air quality estimate.',
    });
  }
};
