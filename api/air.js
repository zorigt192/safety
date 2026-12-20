const {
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
} = require('firebase/firestore/lite');
const { db } = require('./_firebase.js');

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const READING_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours (6 times per 24 hours)
const UB_BOUNDS = '47.80,106.70,48.00,107.10';
const OPEN_METEO_UB_URL =
  'https://api.open-meteo.com/v1/forecast?latitude=47.9077&longitude=106.8832&timezone=Asia%2FUlaanbaatar&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,uv_index_max,sunrise,sunset&forecast_days=1';

const VALID_THEMES = new Set(['sunny', 'cloudy', 'rainy', 'snowy', 'stormy', 'night']);

function getAqiLevel(aqi) {
  if (aqi <= 50) return 'Сайн';
  if (aqi <= 100) return 'Дунд зэрэг';
  if (aqi <= 150) return 'Мэдрэг бүлэгт муу';
  if (aqi <= 200) return 'Муу';
  if (aqi <= 300) return 'Маш муу';
  return 'Аюултай';
}

function clampRounded(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function mapWindDirMn(degreesRaw) {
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
  return dirs[idx] || 'Баруун хойд';
}

function mapWeatherCondition(codeRaw, isDayRaw) {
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

function formatUvLabel(uvRaw) {
  const uvVal = Number(uvRaw);
  const rounded = Number.isFinite(uvVal) ? Math.max(0, Math.round(uvVal)) : 2;
  let label = 'Бага';
  if (rounded >= 11) label = 'Хэт өндөр';
  else if (rounded >= 8) label = 'Маш өндөр';
  else if (rounded >= 6) label = 'Өндөр';
  else if (rounded >= 3) label = 'Дунд';
  return `${rounded} ${label}`.slice(0, 40);
}

function extractTimeHHmm(isoRaw, fallback) {
  if (typeof isoRaw !== 'string') return fallback;
  const match = isoRaw.match(/T(\d{2}:\d{2})/);
  return (match && match[1] ? match[1] : fallback).slice(0, 16);
}

function normalizeCachedWeather(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const tempC = Number(raw.tempC);
  const feelsLikeC = Number(raw.feelsLikeC);
  const highC = Number(raw.highC);
  const lowC = Number(raw.lowC);
  const humid = Number(raw.humid);
  const windKmh = Number(raw.windKmh);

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

  const windDir = typeof raw.windDir === 'string' ? raw.windDir.trim() : '';
  const cond = typeof raw.cond === 'string' ? raw.cond.trim() : '';
  const uv = typeof raw.uv === 'string' ? raw.uv.trim() : '';
  const sunrise = typeof raw.sunrise === 'string' ? raw.sunrise.trim() : '';
  const sunset = typeof raw.sunset === 'string' ? raw.sunset.trim() : '';
  const theme = typeof raw.theme === 'string' ? raw.theme : null;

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

async function fetchLiveWeatherSnapshot() {
  try {
    const res = await fetch(OPEN_METEO_UB_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;

    const json = await res.json();
    if (!json || !json.current) return null;

    const tempC = clampRounded(json.current.temperature_2m, -80, 70, 0);
    const feelsLikeC = clampRounded(json.current.apparent_temperature, -90, 70, tempC);
    const maxArr = json.daily && Array.isArray(json.daily.temperature_2m_max) ? json.daily.temperature_2m_max : [];
    const minArr = json.daily && Array.isArray(json.daily.temperature_2m_min) ? json.daily.temperature_2m_min : [];
    const uvArr = json.daily && Array.isArray(json.daily.uv_index_max) ? json.daily.uv_index_max : [];
    const sunriseArr = json.daily && Array.isArray(json.daily.sunrise) ? json.daily.sunrise : [];
    const sunsetArr = json.daily && Array.isArray(json.daily.sunset) ? json.daily.sunset : [];

    const highC = clampRounded(maxArr[0], -80, 70, Math.max(tempC, tempC + 3));
    const lowC = clampRounded(minArr[0], -80, 70, Math.min(tempC, tempC - 4));
    const humid = clampRounded(json.current.relative_humidity_2m, 0, 100, 45);
    const windKmh = clampRounded(json.current.wind_speed_10m, 0, 300, 10);
    const windDir = mapWindDirMn(json.current.wind_direction_10m).slice(0, 40);
    const mapped = mapWeatherCondition(json.current.weather_code, json.current.is_day);
    const uv = formatUvLabel(uvArr[0]);
    const sunrise = extractTimeHHmm(sunriseArr[0], '07:30');
    const sunset = extractTimeHHmm(sunsetArr[0], '17:30');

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

function parseTimestampMs(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value.toMillis === 'function') {
    return value.toMillis();
  }
  if (typeof value.seconds === 'number') {
    return value.seconds * 1000;
  }
  return 0;
}

async function shouldRecordReading() {
  const latestQuery = query(
    collection(db, 'readings'),
    orderBy('at', 'desc'),
    limit(1)
  );
  const snap = await getDocs(latestQuery);
  if (snap.empty) return true;
  const latestData = snap.docs[0].data() || {};
  const latestMs = parseTimestampMs(latestData.at);
  return latestMs === 0 || Date.now() - latestMs >= READING_INTERVAL_MS;
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const cacheRef = doc(db, 'cache', 'latest');
    const cacheSnap = await getDoc(cacheRef);
    let fallbackWeather = null;

    if (cacheSnap.exists()) {
      const cached = cacheSnap.data() || {};
      const updatedMs = parseTimestampMs(cached.updatedAt);
      const cachedWeather = normalizeCachedWeather(cached.weather);
      fallbackWeather = cachedWeather;

      if (
        updatedMs > 0 &&
        Date.now() - updatedMs < CACHE_TTL_MS &&
        cachedWeather !== null
      ) {
        const stations = Array.isArray(cached.stations) ? cached.stations : [];
        const sortedAsc = [...stations].sort((a, b) => a.aqi - b.aqi);
        const cleanest3 = sortedAsc.slice(0, 3);
        const dirtiest3 = [...sortedAsc].reverse().slice(0, 3);
        const avgAqi = Number(cached.avgAqi || 0);

        return res.status(200).json({
          ok: true,
          configured: true,
          source: 'cache',
          stations,
          avgAqi,
          level: String(cached.level || getAqiLevel(avgAqi)),
          cleanest3,
          dirtiest3,
          stationCount: stations.length,
          weather: cachedWeather,
          updatedAt: new Date(updatedMs).toISOString(),
        });
      }
    }

    const waqiToken = process.env.WAQI_TOKEN;
    if (!waqiToken || !waqiToken.trim()) {
      return res.status(503).json({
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
      });
    }

    const url = `https://api.waqi.info/map/bounds/?latlng=${UB_BOUNDS}&token=${encodeURIComponent(
      waqiToken
    )}`;
    const [waqiRes, liveWeather] = await Promise.all([
      fetch(url, { cache: 'no-store' }),
      fetchLiveWeatherSnapshot(),
    ]);

    if (!waqiRes.ok) {
      return res.status(502).json({
        ok: false,
        configured: true,
        weather: liveWeather || fallbackWeather,
        error: `WAQI request failed with status ${waqiRes.status}`,
      });
    }

    const waqiJson = await waqiRes.json();
    if (waqiJson.status !== 'ok' || !Array.isArray(waqiJson.data)) {
      return res.status(502).json({
        ok: false,
        configured: true,
        weather: liveWeather || fallbackWeather,
        error: 'Unexpected WAQI response format',
      });
    }

    const stations = [];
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
      const aqi = Math.round(numericAqi);
      const cleanName = String((item.station && item.station.name) || 'Unknown Station')
        .trim()
        .slice(0, 200);
      stations.push({
        uid,
        name: cleanName || 'Unknown Station',
        lat,
        lon,
        aqi,
        level: getAqiLevel(aqi),
        time: String((item.station && item.station.time) || '').slice(0, 64),
      });
    }

    const boundedStations = stations.slice(0, 100);
    const avgAqi =
      boundedStations.length > 0
        ? Math.round(
            boundedStations.reduce((sum, s) => sum + s.aqi, 0) / boundedStations.length
          )
        : 0;
    const level = getAqiLevel(avgAqi);

    const sortedAsc = [...boundedStations].sort((a, b) => a.aqi - b.aqi);
    const cleanest3 = sortedAsc.slice(0, 3);
    const dirtiest3 = [...sortedAsc].reverse().slice(0, 3);
    const resolvedWeather = liveWeather || fallbackWeather;

    const cachePayload = {
      stations: boundedStations,
      avgAqi,
      level,
      updatedAt: serverTimestamp(),
    };
    if (resolvedWeather) {
      cachePayload.weather = resolvedWeather;
    }

    await setDoc(cacheRef, cachePayload);

    if (await shouldRecordReading()) {
      await addDoc(collection(db, 'readings'), {
        avgAqi,
        level,
        stationCount: boundedStations.length,
        at: serverTimestamp(),
      });
    }

    const nowIso = new Date().toISOString();

    return res.status(200).json({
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
    });
  } catch (err) {
    console.error('Air API error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({
      ok: false,
      configured: true,
      weather: null,
      error: 'Failed to process air quality data',
    });
  }
};
