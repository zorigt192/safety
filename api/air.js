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

function getAqiLevel(aqi) {
  if (aqi <= 50) return 'Сайн';
  if (aqi <= 100) return 'Дунд зэрэг';
  if (aqi <= 150) return 'Мэдрэг бүлэгт муу';
  if (aqi <= 200) return 'Муу';
  if (aqi <= 300) return 'Маш муу';
  return 'Аюултай';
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
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const cacheRef = doc(db, 'cache', 'latest');
    const cacheSnap = await getDoc(cacheRef);

    if (cacheSnap.exists()) {
      const cached = cacheSnap.data() || {};
      const updatedMs = parseTimestampMs(cached.updatedAt);

      if (updatedMs > 0 && Date.now() - updatedMs < CACHE_TTL_MS) {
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
        updatedAt: '',
        error: 'WAQI_TOKEN тохируулаагүй байна.',
      });
    }

    const url = `https://api.waqi.info/map/bounds/?latlng=${UB_BOUNDS}&token=${encodeURIComponent(
      waqiToken
    )}`;
    const waqiRes = await fetch(url, { cache: 'no-store' });
    if (!waqiRes.ok) {
      return res.status(502).json({
        ok: false,
        configured: true,
        error: `WAQI request failed with status ${waqiRes.status}`,
      });
    }

    const waqiJson = await waqiRes.json();
    if (waqiJson.status !== 'ok' || !Array.isArray(waqiJson.data)) {
      return res.status(502).json({
        ok: false,
        configured: true,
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

    await setDoc(cacheRef, {
      stations: boundedStations,
      avgAqi,
      level,
      updatedAt: serverTimestamp(),
    });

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
      updatedAt: nowIso,
    });
  } catch (err) {
    console.error('Air API error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({
      ok: false,
      configured: true,
      error: 'Failed to process air quality data',
    });
  }
};
