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
import { OperationType, handleFirestoreError, serverDb as db } from '@/firebase';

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
  updatedAt: string;
  error?: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const READING_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours (6 times per 24 hours)
const UB_BOUNDS = '47.80,106.70,48.00,107.10';

export function getAqiLevelName(aqi: number): string {
  if (aqi <= 50) return 'Сайн';
  if (aqi <= 100) return 'Дунд зэрэг';
  if (aqi <= 150) return 'Мэдрэг бүлэгт муу';
  if (aqi <= 200) return 'Муу';
  if (aqi <= 300) return 'Маш муу';
  return 'Аюултай';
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

  if (cacheSnap.exists()) {
    const cached = cacheSnap.data() ?? {};
    const updatedMs = parseTimestampMs(cached.updatedAt);

    if (updatedMs > 0 && Date.now() - updatedMs < CACHE_TTL_MS) {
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
        updatedAt: '',
        error: 'WAQI_TOKEN тохируулаагүй байна.',
      },
    };
  }

  const url = `https://api.waqi.info/map/bounds/?latlng=${UB_BOUNDS}&token=${encodeURIComponent(
    waqiToken
  )}`;
  const waqiRes = await fetch(url, { cache: 'no-store' });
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
        updatedAt: '',
        error: 'Unexpected WAQI response format',
      },
    };
  }

  const stations: WaqiStation[] = [];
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

  try {
    await setDoc(cacheRef, {
      stations: boundedStations,
      avgAqi,
      level,
      updatedAt: serverTimestamp(),
    });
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
      updatedAt: nowIso,
    },
  };
}
