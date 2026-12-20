const crypto = require('crypto');
const {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} = require('firebase/firestore/lite');
const { db } = require('./_firebase.js');

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const ADVICE_BY_LEVEL = {
  'Муу': 'Гарахдаа заавал KN95 маск зүүгээрэй.',
  'Маш муу': 'N95 маск зүүж, гадаа гарахаа цөөлөөрэй. Цонхоо хаа.',
  'Аюултай': 'Гэртээ байгаарай, хүүхдээ гадаа бүү гарга.',
};

function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getUlaanbaatarHourMinute() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ulaanbaatar',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());

  const hourPart = parts.find((p) => p.type === 'hour');
  const minutePart = parts.find((p) => p.type === 'minute');
  const hour = hourPart ? Number(hourPart.value) : 0;
  const minute = minutePart ? Number(minutePart.value) : 0;
  return { hour: hour === 24 ? 0 : hour, minute };
}

function isWithinAlertWindow() {
  const { hour, minute } = getUlaanbaatarHourMinute();
  if (hour >= 7 && hour < 22) return true;
  if (hour === 22 && minute === 0) return true;
  return false;
}

function parseTimestampMs(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  return 0;
}

function resolveBaseOrigin(req) {
  const envUrl = process.env.APP_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl.trim())) {
    try {
      const parsed = new URL(envUrl.trim());
      return parsed.origin;
    } catch {
      // Fall through to host header
    }
  }

  const rawHost = String(
    (req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || ''
  )
    .split(',')[0]
    .trim();

  if (!rawHost || !/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
    return null;
  }

  const isLocal =
    rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
  return `${isLocal ? 'http' : 'https'}://${rawHost}`;
}

module.exports = async function handler(req, res) {
  if (req.method && req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const alertSecret = process.env.ALERT_SECRET;
  const suppliedKey =
    req.query && typeof req.query.key === 'string' ? req.query.key : '';

  if (
    !alertSecret ||
    !alertSecret.trim() ||
    !timingSafeEqualString(suppliedKey, alertSecret)
  ) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const vapidPublic = process.env.VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  if (!vapidPublic || !vapidPrivate) {
    return res.status(503).json({
      sent: 0,
      removed: 0,
      skipped: 'VAPID_PUBLIC_KEY эсвэл VAPID_PRIVATE_KEY тохируулаагүй байна.',
    });
  }

  const baseOrigin = resolveBaseOrigin(req);
  if (!baseOrigin) {
    return res.status(400).json({
      sent: 0,
      removed: 0,
      skipped: 'Хүсэлтийн host хаяг тодорхойгүй байна.',
    });
  }

  const isTest =
    req.query &&
    (req.query.test === '1' || req.query.test === 'true');

  try {
    const airRes = await fetch(`${baseOrigin}/api/air`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    if (!airRes.ok) {
      return res.status(502).json({
        sent: 0,
        removed: 0,
        skipped: `/api/air хүсэлт алдаатай (${airRes.status}).`,
      });
    }

    const airJson = await airRes.json();
    const avgAqi = Number(airJson.avgAqi);
    const level =
      typeof airJson.level === 'string' && airJson.level.trim()
        ? airJson.level.trim()
        : 'Тодорхойгүй';

    if (!Number.isFinite(avgAqi)) {
      return res.status(502).json({
        sent: 0,
        removed: 0,
        skipped: 'avgAqi өгөгдөл хүчингүй байна.',
      });
    }

    const stateRef = doc(db, 'alerts', 'state');

    if (!isTest) {
      if (avgAqi < 151) {
        return res.status(200).json({
          sent: 0,
          removed: 0,
          skipped: `AQI 151-ээс бага байна (${avgAqi}).`,
        });
      }

      if (!isWithinAlertWindow()) {
        return res.status(200).json({
          sent: 0,
          removed: 0,
          skipped: 'Улаанбаатарын цагаар 07:00–22:00 хооронд биш байна.',
        });
      }

      const stateSnap = await getDoc(stateRef);
      if (stateSnap.exists()) {
        const stateData = stateSnap.data() || {};
        const lastLevel =
          typeof stateData.lastLevel === 'string' ? stateData.lastLevel : '';
        const lastSentMs = parseTimestampMs(stateData.lastSentAt);
        const sixHoursAgo = Date.now() - SIX_HOURS_MS;

        if (lastLevel === level && lastSentMs > sixHoursAgo) {
          return res.status(200).json({
            sent: 0,
            removed: 0,
            skipped: `Сүүлийн 6 цагт "${level}" түвшний мэдэгдэл илгээгдсэн байна.`,
          });
        }
      }
    }

    const subject =
      process.env.VAPID_SUBJECT && process.env.VAPID_SUBJECT.trim()
        ? process.env.VAPID_SUBJECT.trim()
        : 'mailto:alerts@araap-ub.vercel.app';

    const { sendNotification, setVapidDetails } = await import('web-push');
    setVapidDetails(subject, vapidPublic.trim(), vapidPrivate.trim());

    const advice =
      ADVICE_BY_LEVEL[level] ||
      'Гадаа удаан бүү бай, шүүлтүүртэй амны хаалт зүүгээрэй.';
    const notificationPayload = isTest
      ? {
          title: `Туршилт: AQI ${avgAqi} — ${level}`,
          body: `Туршилт: AQI ${avgAqi} — ${level}`,
          url: '/',
        }
      : {
          title: `Агаар: ${level}`,
          body: `Хотын дундаж AQI ${avgAqi}. ${advice}`,
          url: '/',
        };

    const payloadJson = JSON.stringify(notificationPayload);
    const subsSnap = await getDocs(collection(db, 'pushSubs'));

    let sent = 0;
    let removed = 0;

    const sendTasks = subsSnap.docs.map(async (subDoc) => {
      const subData = subDoc.data() || {};
      const endpoint = typeof subData.endpoint === 'string' ? subData.endpoint : '';
      const keys = subData.keys && typeof subData.keys === 'object' ? subData.keys : null;

      if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
        await deleteDoc(doc(db, 'pushSubs', subDoc.id)).catch(() => {});
        removed += 1;
        return;
      }

      try {
        await sendNotification(
          {
            endpoint,
            keys: {
              p256dh: String(keys.p256dh),
              auth: String(keys.auth),
            },
          },
          payloadJson
        );
        sent += 1;
      } catch (err) {
        const statusCode = err && typeof err.statusCode === 'number' ? err.statusCode : 0;
        if (statusCode === 404 || statusCode === 410) {
          await deleteDoc(doc(db, 'pushSubs', subDoc.id)).catch(() => {});
          removed += 1;
        }
      }
    });

    await Promise.all(sendTasks);

    if (!isTest) {
      await setDoc(stateRef, {
        lastLevel: level.slice(0, 64),
        lastSentAt: serverTimestamp(),
        sent,
      });
    }

    return res.status(200).json({
      sent,
      removed,
      skipped: null,
    });
  } catch (err) {
    console.error('Alert API error:', err instanceof Error ? err.message : 'Unknown error');
    return res.status(500).json({
      sent: 0,
      removed: 0,
      skipped: 'Мэдэгдэл илгээх явцад алдаа гарлаа.',
    });
  }
};
